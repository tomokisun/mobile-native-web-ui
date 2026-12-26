import { parseSync } from 'vite';

type Node = { type: string; start: number; end: number; [key: string]: any };

/**
 * Next.js replaces `next/font` at build time. A module cannot export every font there is, so the
 * import becomes one function that is told the name. Paths of local fonts become URLs. Line numbers stay.
 */
export function withFonts(code: string, file: string): string {
  const { program, errors } = parseSync(file, code, /\.js$/.test(file) ? { lang: 'jsx' } : {});
  if (errors.length > 0) return code;
  const edits: { start: number; end: number; text: string }[] = [];
  const local = new Set<string>();
  let count = 0;
  for (const statement of program.body as unknown as Node[]) {
    if (statement.type !== 'ImportDeclaration' || statement.importKind === 'type') continue;
    const { value } = statement.source;
    if (value === 'next/font/google') {
      const helper = `__mnwuiFont${count++}`;
      const fonts = (statement.specifiers as Node[]).filter((s) => s.type === 'ImportSpecifier' && s.importKind !== 'type')
        .map((s) => ` const ${s.local.name} = ${helper}('${s.imported.name}');`);
      edits.push({ start: statement.start, end: statement.end, text: `import { googleFont as ${helper} } from '@mnwui/adapters/next/font';${fonts.join('')}` });
    } else if (value === 'next/font/local') {
      for (const s of statement.specifiers as Node[]) local.add(s.local.name);
      edits.push({ start: statement.source.start, end: statement.source.end, text: "'@mnwui/adapters/next/font'" });
    }
  }
  const visit = (node: Node, isInFont: boolean) => {
    if (node.type === 'CallExpression' && local.has(node.callee.name)) isInFont = true;
    if (isInFont && node.type === 'Property' && /^(src|path)$/.test(node.key.name) && typeof node.value.value === 'string') {
      edits.push({ start: node.value.start, end: node.value.end, text: `new URL(${JSON.stringify(node.value.value)}, import.meta.url).href` });
    }
    for (const key in node) {
      const value = node[key];
      for (const child of Array.isArray(value) ? value : [value]) if (typeof child?.type === 'string') visit(child, isInFont);
    }
  };
  if (local.size > 0) visit(program as unknown as Node, false);
  return edits.sort((a, b) => b.start - a.start).reduce((text, { start, end, text: next }) => text.slice(0, start) + next + text.slice(end), code);
}
