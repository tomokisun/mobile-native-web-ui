import { parseSync } from 'vite';

type Node = { type: string; start: number; end: number; [key: string]: any };

export interface ConvertedEntry {
  code: string;
  /** What the person still has to do by hand. */
  notes: string[];
}

const ROUTERS = new Set(['BrowserRouter', 'HashRouter']);
const DATA_ROUTERS = new Set(['createBrowserRouter', 'createHashRouter']);
const isRouterPackage = (source: string) => /^react-router(-dom)?(\/dom)?$/.test(source);

/**
 * Turns the entry of a web app (`createRoot(...).render(<Providers><App /></Providers>)`) into a
 * module that exports the same tree as `MobileApp`, with the router replaced. `rebase` rewrites
 * relative imports. Returns undefined when the file does not render anything.
 */
export function convertEntry(code: string, file: string, rebase: (source: string) => string): ConvertedEntry | undefined {
  const { program, errors } = parseSync(file, code, /\.[cm]?js$/.test(file) ? { lang: 'jsx' } : {});
  if (errors.length > 0) throw new Error(`${file}: ${errors[0].message}`);
  const body = program.body as unknown as Node[];
  const render = body.map((statement) => ({ statement, element: renderedElement(statement) })).find((r) => r.element);
  if (!render) return undefined;

  const edits: { start: number; end: number; text: string }[] = [];
  const replace = (node: Node, text: string) => edits.push({ start: node.start, end: node.end, text });
  const notes: string[] = [];
  const added = new Set<string>();
  const local = new Map<string, { name: string; source: string }>();
  for (const statement of body) {
    if (statement.type !== 'ImportDeclaration') continue;
    for (const s of statement.specifiers) local.set(s.local.name, { name: s.imported?.name ?? 'default', source: statement.source.value });
  }
  const isImport = (name: string, names: Set<string>, source: (s: string) => boolean) => {
    const from = local.get(name);
    return from !== undefined && names.has(from.name) && source(from.source);
  };

  const dropped = new Set<string>();
  visit(program as unknown as Node, (node, parent) => {
    const name = node.name as string;
    if (node.type === 'JSXIdentifier' && (parent?.type === 'JSXOpeningElement' || parent?.type === 'JSXClosingElement')) {
      if (isImport(name, ROUTERS, isRouterPackage)) {
        replace(node, 'ScreenRouter');
        added.add("import { ScreenRouter } from '@mnwui/adapters/react-router';");
        dropped.add(name);
      }
      if (isImport(name, new Set(['RouterProvider']), isRouterPackage)) {
        replace(node, 'ScreenRouterProvider');
        added.add("import { ScreenRouterProvider } from '@mnwui/adapters/react-router';");
        dropped.add(name);
      }
      if (isImport(name, new Set(['RouterProvider']), (s) => s === '@tanstack/react-router')) {
        replace(node, 'ScreenRouterProvider');
        added.add("import { ScreenRouterProvider } from '@mnwui/adapters/tanstack-router';");
        dropped.add(name);
      }
    }
    if (node.type === 'JSXOpeningElement' && isImport(node.name.name, new Set(['RouterProvider']), isRouterPackage)) {
      const router = (node.attributes as Node[]).find((a) => a.name?.name === 'router');
      if (router) replace(router.name, 'routes');
      const from = local.get(router?.value?.expression?.name);
      if (from) notes.push(`${from.source} の createBrowserRouter に渡している配列をexportして、mobile/web/src の ScreenRouterProvider の routes に渡してください`);
    }
    if (node.type === 'NewExpression' && isImport(node.callee.name, new Set(['QueryClient']), (s) => s === '@tanstack/react-query')) {
      edits.push({ start: node.start, end: node.start, text: 'shareQueries(' }, { start: node.end, end: node.end, text: ')' });
      added.add("import { shareQueries } from '@mnwui/adapters/queries';");
    }
    if (node.type === 'CallExpression' && isImport(node.callee.name, DATA_ROUTERS, isRouterPackage)) {
      const [routes] = node.arguments as Node[];
      edits.push({ start: node.start, end: routes.start, text: '' }, { start: routes.end, end: node.end, text: '' });
      dropped.add(node.callee.name);
    }
  });

  const container = new Set<string>();
  for (const statement of body) {
    if (statement === render.statement) {
      replace(statement, `export function MobileApp() {\n  return (\n    \0\n  );\n}`);
      continue;
    }
    if (statement.type === 'ImportDeclaration') {
      const source = statement.source.value as string;
      if (/^react-dom(\/client)?$/.test(source)) { replace(statement, ''); continue; }
      if (/reportWebVitals|serviceWorker/i.test(source)) { statement.specifiers.forEach((s: Node) => container.add(s.local.name)); replace(statement, ''); continue; }
      if (source.startsWith('.')) replace(statement.source, JSON.stringify(rebase(source)).replaceAll('"', "'"));
      const kept = (statement.specifiers as Node[]).filter((s) => !dropped.has(s.local.name));
      if (kept.length < statement.specifiers.length) {
        const isNamed = kept.every((s) => s.type === 'ImportSpecifier');
        replace(statement, kept.length > 0 && isNamed ? `import { ${kept.map((s) => code.slice(s.start, s.end)).join(', ')} } from '${source}';` : '');
      }
    }
    // The root and its container, `serviceWorker.unregister()` and the like.
    const text = code.slice(statement.start, statement.end);
    if (statement.type === 'VariableDeclaration' && /createRoot\(|hydrateRoot\(|getElementById\(|querySelector\(/.test(text)) replace(statement, '');
    if (statement.type === 'IfStatement' && /[rR]oot|container/i.test(code.slice(statement.test.start, statement.test.end))) replace(statement, '');
    if (statement.type === 'ExpressionStatement' && container.has(statement.expression.callee?.name ?? statement.expression.callee?.object?.name)) replace(statement, '');
  }

  const inside = (outer: { start: number; end: number }) => (e: { start: number; end: number }) => e.start >= outer.start && e.end <= outer.end;
  const apply = (from: number, to: number, list: typeof edits) => {
    let text = '';
    let at = from;
    for (const edit of [...list].sort((a, b) => a.start - b.start || b.end - a.end)) {
      if (edit.start < at) continue;
      text += code.slice(at, edit.start) + edit.text;
      at = edit.end;
    }
    return text + code.slice(at, to);
  };
  const element = render.element!;
  const tree = apply(element.start, element.end, edits.filter(inside(element)));
  const module = apply(0, code.length, edits).replace('\0', () => tree);
  const imports = [...added].join('\n');
  return { code: `${imports ? `${imports}\n` : ''}${module.replace(/\n{3,}/g, '\n\n').trim()}\n`, notes };
}

/** The element of a top-level `x.render(<App />)`, also with `!`, `?.` or inside a block. */
function renderedElement(statement: Node): Node | undefined {
  if (!/^(ExpressionStatement|IfStatement|BlockStatement)$/.test(statement.type)) return undefined;
  let found: Node | undefined;
  visit(statement, (node) => {
    if (found || node.type !== 'CallExpression') return;
    const name = node.callee.property?.name ?? node.callee.name;
    const index = name === 'hydrateRoot' ? 1 : 0;
    if (/^(render|hydrate|hydrateRoot)$/.test(name) && /^JSX/.test(node.arguments[index]?.type)) found = node.arguments[index];
  });
  return found;
}

function visit(node: Node, enter: (node: Node, parent?: Node) => void, parent?: Node): void {
  enter(node, parent);
  for (const key in node) {
    const value = node[key];
    for (const child of Array.isArray(value) ? value : [value]) if (typeof child?.type === 'string') visit(child, enter, node);
  }
}
