// Lists what each entry point of an npm package exports, read from the declarations tsc writes.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import ts from 'typescript-ast';

const printer = ts.createPrinter({ removeComments: true });
const has = (node, kind) => node.modifiers?.some((modifier) => modifier.kind === kind) ?? false;

/** `path` is a `.d.ts` file. The names it exports, with the code of each. */
export function exportsOf(path) {
  const { file, locals, imports } = read(path);
  const found = new Map();
  for (const node of file.statements) {
    if (has(node, ts.SyntaxKind.ExportKeyword)) {
      for (const name of namesOf(node)) add(found, has(node, ts.SyntaxKind.DefaultKeyword) ? 'default' : name, { path, code: print(node, file) });
    } else if (ts.isExportAssignment(node)) {
      const local = ts.isIdentifier(node.expression) && locals.get(node.expression.text);
      found.set('default', local ? { path, code: local } : { path, code: print(node, file) });
    } else if (ts.isExportDeclaration(node)) {
      const from = node.moduleSpecifier?.text;
      const target = from?.startsWith('.') ? exportsOf(resolve(path, from)) : undefined;
      if (!node.exportClause) {
        if (!target) throw new Error(`${path}: export * from '${from}' hides what is exported`);
        for (const [name, value] of target) if (name !== 'default') found.set(name, value);
        continue;
      }
      for (const { name, propertyName, isTypeOnly } of node.exportClause.elements) {
        const original = (propertyName ?? name).text;
        const type = node.isTypeOnly || isTypeOnly ? 'type ' : '';
        const imported = !from && imports.get(original);
        const value = target?.get(original)
          ?? (imported && imported.startsWith('.') ? exportsOf(resolve(path, imported)).get(original) : undefined)
          ?? (from ? { path, code: `export { ${type}${original} } from '${from}';` } : { path, code: locals.get(original) ?? `export { ${type}${original} } from '${imports.get(original)}';` });
        found.set(name.text, value);
      }
    }
  }
  return found;
}

/**
 * What the signatures of `exported` use besides: `hidden` is code of the same file that is not
 * exported, `missing` are types of ours that `importable` lacks, by name, with who uses them.
 */
export function usedBy(exported, importable) {
  const hidden = new Map();
  const missing = new Map();
  const visit = (user, { path, code }) => {
    const { file, locals, imports } = read(path);
    const names = [...code.matchAll(/(?<![\w.'"-])([A-Za-z]\w+)(?![\w'"]|\??:)/g)].map(([, name]) => name);
    for (const used of new Set(names)) {
      if (exported.has(used) || importable.has(used) || used === user || new RegExp(`^export default (async )?\\w+ ${used}\\b`).test(code)) continue;
      const from = imports.get(used);
      if (from ? /^(\.|@mnwui)/.test(from) && /^[A-Z]/.test(used) : locals.has(used) && isExported(file, used)) {
        missing.set(used, [...(missing.get(used) ?? []), user]);
      } else if (!from && locals.has(used) && !hidden.has(used)) {
        const value = { path, code: locals.get(used).replace(/^declare /gm, '') };
        hidden.set(used, value);
        visit(used, value);
      }
    }
    for (const [, used] of code.matchAll(/import\("(?:\.|@mnwui)[^"]*"\)\.(\w+)/g)) {
      if (!importable.has(used)) missing.set(used, [...(missing.get(used) ?? []), user]);
    }
  };
  for (const [name, value] of exported) visit(name, value);
  return { hidden, missing };
}

const isExported = (file, name) => file.statements.some((node) => has(node, ts.SyntaxKind.ExportKeyword) && namesOf(node).includes(name));

const cache = new Map();
function read(path) {
  if (cache.has(path)) return cache.get(path);
  const file = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
  const locals = new Map();
  const imports = new Map();
  for (const node of file.statements) {
    for (const name of namesOf(node)) locals.set(name, `${locals.has(name) ? `${locals.get(name)}\n` : ''}${print(node, file)}`);
    if (!ts.isImportDeclaration(node)) continue;
    const { name, namedBindings } = node.importClause ?? {};
    for (const one of [name, namedBindings?.name, ...(namedBindings?.elements ?? []).map((element) => element.name)]) {
      if (one) imports.set(one.text, node.moduleSpecifier.text);
    }
  }
  const result = { file, locals, imports };
  cache.set(path, result);
  return result;
}

const namesOf = (node) => (ts.isVariableStatement(node)
  ? node.declarationList.declarations.map((declaration) => declaration.name.text)
  : !ts.isImportDeclaration(node) && node.name?.text ? [node.name.text] : []);

/** Overloads share a name. */
function add(found, name, value) {
  const known = found.get(name);
  found.set(name, known ? { ...value, code: `${known.code}\n${value.code}` } : value);
}

const print = (node, file) => printer.printNode(ts.EmitHint.Unspecified, node, file).replace(/^(    )+/gm, (indent) => ' '.repeat(indent.length / 2)).replace(/^export declare /gm, 'export ');

function resolve(from, specifier) {
  const base = join(dirname(from), specifier.replace(/\.(tsx?|js)$/, ''));
  const path = [`${base}.d.ts`, join(base, 'index.d.ts')].find((candidate) => existsSync(candidate));
  if (!path) throw new Error(`${from}: cannot find ${specifier}`);
  return path;
}
