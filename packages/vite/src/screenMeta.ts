import type { ManifestRoute } from '@mnwui/bridge/contract';
import { parseSync } from 'vite';

type Node = { type: string; start: number; [key: string]: any };

const FIELDS = ['route', 'presentation', 'options', 'preload', 'native'] as const;

/**
 * Reads the manifest part of a `defineScreen` call without running the module. Only
 * literals and top-level constants are allowed, so the manifest never depends on app code.
 */
export function readScreenMeta(code: string, file: string): ManifestRoute | undefined {
  const { program, errors } = parseSync(file, code);
  if (errors.length > 0) throw new Error(`${file}: ${errors[0].message}`);
  const body = program.body as unknown as Node[];
  const constants = new Map<string, Node>();
  let definition: Node | undefined;

  for (const statement of body) {
    const declaration = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
    if (declaration?.type === 'VariableDeclaration' && declaration.kind === 'const') {
      for (const d of declaration.declarations) if (d.id.type === 'Identifier' && d.init) constants.set(d.id.name, d.init);
    }
    if (statement.type === 'ExportDefaultDeclaration') definition = statement.declaration;
  }
  if (definition?.type === 'Identifier') definition = constants.get(definition.name);
  if (definition?.type !== 'CallExpression' || definition.callee.name !== 'defineScreen') return undefined;

  const meta: Record<string, unknown> = {};
  for (const property of definition.arguments[0].properties as Node[]) {
    const key = property.key?.name ?? property.key?.value;
    if (FIELDS.includes(key)) meta[key] = evaluate(property.value, key);
  }
  if (typeof meta.route !== 'string' || !meta.route.startsWith('/')) {
    throw new Error(`${file}: defineScreen needs a \`route\` that starts with "/"`);
  }
  const { route, presentation = 'push', ...rest } = meta;
  return { pattern: route, presentation, ...rest } as ManifestRoute;

  function evaluate(node: Node, path: string): unknown {
    switch (node.type) {
      case 'Literal': return node.value;
      case 'TemplateLiteral': if (node.expressions.length === 0) return node.quasis[0].value.cooked; break;
      case 'UnaryExpression': if (node.operator === '-') return -(evaluate(node.argument, path) as number); break;
      case 'ArrayExpression': return node.elements.map((e: Node, i: number) => evaluate(e, `${path}[${i}]`));
      case 'ObjectExpression': return Object.fromEntries(node.properties.map((p: Node) => {
        if (p.type === 'SpreadElement' || p.computed) throw invalid(p, path);
        const key = p.key.name ?? p.key.value;
        return [key, evaluate(p.value, `${path}.${key}`)];
      }));
      case 'Identifier': if (constants.has(node.name)) return evaluate(constants.get(node.name)!, path); break;
      case 'TSAsExpression': case 'TSSatisfiesExpression': case 'ParenthesizedExpression': return evaluate(node.expression, path);
    }
    throw invalid(node, path);
  }

  function invalid(node: Node, path: string): Error {
    const line = code.slice(0, node.start).split('\n').length;
    return new Error(`${file}:${line}: \`${path}\` must be a literal, because it goes into the route manifest at build time`);
  }
}
