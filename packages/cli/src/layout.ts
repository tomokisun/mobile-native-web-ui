import { parseSync } from 'vite';

type Node = { type: string; start: number; end: number; [key: string]: any };

export interface Providers {
  /** A module that exports `LayoutProviders`, or nothing when the layout has none. */
  code?: string;
  /** Components whose props need something from the layout itself. */
  skipped: string[];
}

/**
 * The components a Next.js layout puts around its pages: those between the root and `{children}`,
 * or `<Component>` in `_app`. What stands next to the page, like a header, stays on the web.
 */
export function layoutProviders(code: string, file: string, rebase: (source: string) => string): Providers {
  const { program, errors } = parseSync(file, code, /\.js$/.test(file) ? { lang: 'jsx' } : {});
  if (errors.length > 0) throw new Error(`${file}: ${errors[0].message}`);
  const imports = new Map<string, { specifier: string; source: string }>();
  for (const statement of program.body as unknown as Node[]) {
    if (statement.type !== 'ImportDeclaration' || statement.importKind === 'type') continue;
    for (const s of statement.specifiers as Node[]) {
      const text = code.slice(s.start, s.end);
      imports.set(s.local.name, { specifier: s.type === 'ImportSpecifier' ? `{ ${text} }` : text, source: statement.source.value });
    }
  }

  const around = pathToPage(program as unknown as Node) ?? [];
  const used: { name: string; attributes: string }[] = [];
  const skipped: string[] = [];
  for (const { openingElement: { name: tag, attributes } } of around) {
    const name = tag.type === 'JSXMemberExpression' ? tag.object.name : tag.name;
    const from = imports.get(name);
    if (!from || /^next\//.test(from.source)) continue;
    const full = code.slice(tag.start, tag.end);
    if ((attributes as Node[]).some((a) => a.type !== 'JSXAttribute' || !isConstant(a.value))) { skipped.push(full); continue; }
    used.push({ name: full, attributes: (attributes as Node[]).map((a) => ` ${code.slice(a.start, a.end)}`).join('') });
  }
  if (used.length === 0) return { skipped };

  const lines = [...new Set(used.map(({ name }) => name.split('.')[0]))].map((name) => {
    const { specifier, source } = imports.get(name)!;
    return `import ${specifier} from '${source.startsWith('.') ? rebase(source) : source}';`;
  });
  const tree = used.reduceRight((inner, { name, attributes }) => `<${name}${attributes}>${inner}</${name}>`, '{children}');
  return {
    skipped,
    code: `import type { ReactNode } from 'react';\n${lines.join('\n')}\n\nexport function LayoutProviders({ children }: { children: ReactNode }) {\n  return ${used.length === 1 ? tree : `(\n    ${tree}\n  )`};\n}\n`,
  };
}

/** The elements around the page, outermost first. */
function pathToPage(node: Node, around: Node[] = []): Node[] | undefined {
  if (node.type === 'JSXExpressionContainer' && node.expression.name === 'children') return around;
  if (node.type === 'JSXElement') {
    if (node.openingElement.name.name === 'Component') return around;
    around = [...around, node];
  }
  for (const key in node) {
    // A page handed over as a prop is not inside the element.
    for (const child of Array.isArray(node[key]) ? node[key] : [node[key]]) {
      const found = typeof child?.type === 'string' ? pathToPage(child, around) : undefined;
      if (found) return found;
    }
  }
  return undefined;
}

/** Can the value move to another module as it is? */
function isConstant(node: Node | null): boolean {
  switch (node?.type) {
    case undefined: case 'Literal': return true;
    case 'JSXExpressionContainer': return isConstant(node!.expression);
    case 'ObjectExpression': return node!.properties.every((p: Node) => p.type === 'Property' && !p.computed && isConstant(p.value));
    case 'ArrayExpression': return node!.elements.every((e: Node | null) => e !== null && isConstant(e));
    default: return false;
  }
}
