import { parseSync } from 'vite';

type Node = { type: string; start: number; end: number; [key: string]: any };

export interface ConvertedEntry {
  code: string;
  /** What the person still has to do by hand. */
  notes: string[];
}


/**
 * Turns the entry of a web app (`createRoot(...).render(<Providers><App /></Providers>)`) into a
 * module that exports the same tree as `MobileApp`. `rebase` rewrites relative imports. Returns undefined when the file does not render anything.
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

  visit(program as unknown as Node, (node) => {
    if (node.type !== 'NewExpression' || !isImport(node.callee.name, new Set(['QueryClient']), (s) => s === '@tanstack/react-query')) return;
    edits.push({ start: node.start, end: node.start, text: 'shareQueries(' }, { start: node.end, end: node.end, text: ')' });
    added.add("import { shareQueries } from '@mnwui/adapters/queries';");
  });
  // `enableMocking().then(() => root.render(<App />))`: the shell decides when to draw.
  const { expression } = render.statement;
  const starter = expression?.type === 'AwaitExpression' ? expression.argument : expression;
  if (starter?.type === 'CallExpression' && !/^(render|hydrate|hydrateRoot)$/.test(starter.callee.property?.name ?? starter.callee.name)) {
    notes.push(`${file} は、描画の前に \`${code.slice(starter.start, starter.callee.object?.end ?? starter.callee.end).replace(/\s+/g, ' ')}\` を実行しています。アプリでも必要なら、mobile/web/src/main.tsx の \`startApp\` の前で実行してください`);
  }

  const container = new Set<string>();
  for (const statement of body) {
    if (statement === render.statement) {
      replace(statement, `export function MobileApp() {\n  return (\n    \0\n  );\n}`);
      continue;
    }
    if (statement.type === 'ImportDeclaration') {
      const source = statement.source.value as string;
      if (/^react-dom(\/client)?$/.test(source)) { replace(statement, ''); continue; }
      if (source.startsWith('virtual:')) {
        statement.specifiers.forEach((s: Node) => container.add(s.local.name));
        replace(statement, '');
        notes.push(`${file} の \`${source}\` は、元のViteの設定にあるプラグインのものなので写していません`);
        continue;
      }
      if (/reportWebVitals|serviceWorker/i.test(source)) { statement.specifiers.forEach((s: Node) => container.add(s.local.name)); replace(statement, ''); continue; }
      if (source.startsWith('.')) replace(statement.source, JSON.stringify(rebase(source)).replaceAll('"', "'"));
    }
    // The root and its container, `serviceWorker.unregister()` and the like.
    const text = code.slice(statement.start, statement.end);
    if (statement.type === 'VariableDeclaration' && /createRoot\(|hydrateRoot\(|getElementById\(|querySelector\(/.test(text)) replace(statement, '');
    // `const update = registerSW(...)`, and later `update()`.
    if (statement.type === 'VariableDeclaration' && statement.declarations.length === 1 && container.has(statement.declarations[0].init?.callee?.name)) {
      container.add(statement.declarations[0].id.name);
      replace(statement, '');
    }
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
