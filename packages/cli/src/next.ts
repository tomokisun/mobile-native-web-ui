import { parseSync } from 'vite';

type Node = { type: string; [key: string]: any };

/**
 * Does the component a page exports take anything? One that takes nothing draws the same without
 * the props that `getServerSideProps` returns, which are then translations or a sign-in check.
 */
export function takesProps(code: string, file: string): boolean {
  const { program, errors } = parseSync(file, code, /\.js$/.test(file) ? { lang: 'jsx' } : {});
  if (errors.length > 0) return true;
  const body = (program.body as unknown as Node[]).map((s) => (s.type === 'ExportNamedDeclaration' && s.declaration) || s);
  let page: Node | undefined = body.find((s) => s.type === 'ExportDefaultDeclaration')?.declaration;
  if (page?.type === 'Identifier') {
    const { name } = page;
    page = body.find((s) => s.type === 'FunctionDeclaration' && s.id.name === name)
      ?? body.flatMap((s) => (s.type === 'VariableDeclaration' ? s.declarations : [])).find((d: Node) => d.id.name === name)?.init;
  }
  return !page || !/^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/.test(page.type) || page.params.length > 0;
}
