import { parseSync } from 'vite';

type Node = { type: string; start: number; end: number; [key: string]: any };

const NAMES = ['getServerSideProps', 'getStaticProps', 'getStaticPaths'];
export const SERVER_EXPORTS = new RegExp(NAMES.join('|'));

/**
 * Takes `getServerSideProps` and the like out of a page, and the imports only they use, as the
 * browser build of Next.js does. Line numbers stay the same.
 */
export function withoutServerExports(code: string, file: string): string {
  const { program, errors } = parseSync(file, code, /\.js$/.test(file) ? { lang: 'jsx' } : {});
  if (errors.length > 0) return code;
  const body = program.body as unknown as Node[];
  const removed: Node[] = [];
  const isServer = (name?: string) => name !== undefined && NAMES.includes(name);

  for (const statement of body) {
    const { declaration } = statement;
    if (statement.type === 'ExportNamedDeclaration' && (isServer(declaration?.id?.name) || (declaration?.declarations?.length === 1 && isServer(declaration.declarations[0].id.name)))) removed.push(statement);
    else if (statement.type === 'ExportNamedDeclaration' && statement.specifiers?.length > 0) {
      const server = statement.specifiers.filter((s: Node) => isServer(s.exported.name));
      if (server.length === statement.specifiers.length) removed.push(statement);
      else removed.push(...server.map((s: Node) => ({ ...s, end: s.end + /^\s*,?/.exec(code.slice(s.end))![0].length })));
    }
  }
  if (removed.length === 0) return code;
  // Exported further down, by name.
  removed.push(...body.filter((s) => isServer(s.id?.name) || (s.type === 'VariableDeclaration' && s.declarations.length === 1 && isServer(s.declarations[0].id.name))));

  const isRemoved = (node: Node) => removed.some((r) => node.start >= r.start && node.end <= r.end);
  const used = new Set<string>();
  const usedByServer = new Set<string>();
  const visit = (node: Node) => {
    if (node.type === 'ImportDeclaration') return;
    if (node.type === 'Identifier' || node.type === 'JSXIdentifier') (isRemoved(node) ? usedByServer : used).add(node.name);
    for (const key in node) {
      const value = node[key];
      for (const child of Array.isArray(value) ? value : [value]) if (typeof child?.type === 'string') visit(child);
    }
  };
  visit(program as unknown as Node);
  for (const statement of body) {
    if (statement.type !== 'ImportDeclaration' || statement.specifiers.length === 0) continue;
    const names = statement.specifiers.map((s: Node) => s.local.name as string);
    if (names.some((name: string) => usedByServer.has(name) || isServer(name)) && !names.some((name: string) => used.has(name))) removed.push(statement);
  }
  let result = code;
  for (const { start, end } of removed) result = result.slice(0, start) + code.slice(start, end).replace(/[^\n]/g, ' ') + result.slice(end);
  return result;
}
