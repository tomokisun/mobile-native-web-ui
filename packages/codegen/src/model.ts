import ts from 'typescript-ast';

export type TypeRef =
  | { kind: 'string' | 'double' | 'int' | 'boolean' | 'json' | 'record' }
  | { kind: 'array'; of: TypeRef }
  | { kind: 'object'; name: string }
  | { kind: 'enum'; name: string };

export type Field = { name: string; type: TypeRef; optional: boolean; doc: string[] };
export type ObjectType = { kind: 'object'; name: string; fields: Field[]; doc: string[] };
export type EnumType = { kind: 'enum'; name: string; values: string[]; doc: string[] };
export type Method = { name: string; params?: string; result?: string; version: number; doc: string[] };
export type Module = { key: string; name: string; methods: Method[] };
export type Event = { topic: string; payload: string; empty: boolean; doc: string[] };

export type Contract = {
  types: (ObjectType | EnumType)[];
  nativeModules: Module[];
  webModules: Module[];
  nativeEvents: Event[];
  webEvents: Event[];
};

const MAPS = ['NativeModules', 'WebModules', 'NativeEvents', 'WebEvents'];

export function parseContract(source: string): Contract {
  const file = ts.createSourceFile('contract.ts', source, ts.ScriptTarget.Latest, true);
  const interfaces = new Map<string, ts.InterfaceDeclaration>();
  const enums = new Map<string, EnumType>();

  for (const node of file.statements) {
    if (ts.isInterfaceDeclaration(node)) interfaces.set(node.name.text, node);
    if (ts.isTypeAliasDeclaration(node) && node.name.text !== 'Json') {
      const members = ts.isUnionTypeNode(node.type) ? node.type.types : [node.type];
      const values = members.map((m) => {
        if (ts.isLiteralTypeNode(m) && ts.isStringLiteral(m.literal)) return m.literal.text;
        throw at(m, 'type aliases must be unions of string literals');
      });
      enums.set(node.name.text, { kind: 'enum', name: node.name.text, values, doc: docOf(node) });
    }
  }

  function typeRef(node: ts.TypeNode, int: boolean): TypeRef {
    switch (node.kind) {
      case ts.SyntaxKind.StringKeyword: return { kind: 'string' };
      case ts.SyntaxKind.NumberKeyword: return { kind: int ? 'int' : 'double' };
      case ts.SyntaxKind.BooleanKeyword: return { kind: 'boolean' };
    }
    if (ts.isArrayTypeNode(node)) return { kind: 'array', of: typeRef(node.elementType, int) };
    if (ts.isTypeReferenceNode(node)) {
      const name = node.typeName.getText();
      if (name === 'Json') return { kind: 'json' };
      if (name === 'Record') return { kind: 'record' };
      if (enums.has(name)) return { kind: 'enum', name };
      if (interfaces.has(name)) return { kind: 'object', name };
    }
    throw at(node, `unsupported type ${node.getText()}`);
  }

  const properties = (name: string) => {
    const node = interfaces.get(name);
    if (!node) throw new Error(`contract is missing ${name}`);
    return node.members.map((m) => {
      if (!ts.isPropertySignature(m) || !m.type) throw at(m, 'expected a property');
      return { name: (m.name as ts.Identifier | ts.StringLiteral).text, node: m, type: m.type };
    });
  };

  const modules = (map: string): Module[] => properties(map).map(({ name: key, type }) => {
    const name = type.getText();
    const methods = interfaces.get(name)!.members.map((m): Method => {
      if (!ts.isMethodSignature(m) || !m.type) throw at(m, 'modules contain only methods');
      if (m.parameters.length > 1) throw at(m, 'methods take one parameter object');
      return {
        name: m.name.getText(),
        params: m.parameters[0]?.type?.getText(),
        result: m.type.kind === ts.SyntaxKind.VoidKeyword ? undefined : m.type.getText(),
        version: Number(tag(m, 'version') ?? 1),
        doc: docOf(m),
      };
    });
    return { key, name, methods };
  });

  const events = (map: string): Event[] => properties(map).map(({ name, node, type }) => ({
    topic: name, payload: type.getText(), empty: type.getText() === 'EmptyPayload', doc: docOf(node),
  }));

  const nativeModules = modules('NativeModules');
  const webModules = modules('WebModules');
  const skip = new Set([...MAPS, 'EmptyPayload', ...nativeModules.map((m) => m.name), ...webModules.map((m) => m.name)]);

  // Keep declaration order so diffs of the generated files follow the contract.
  const types = file.statements.flatMap((node): (ObjectType | EnumType)[] => {
    if (ts.isTypeAliasDeclaration(node)) return enums.has(node.name.text) ? [enums.get(node.name.text)!] : [];
    if (!ts.isInterfaceDeclaration(node) || skip.has(node.name.text)) return [];
    const fields = properties(node.name.text).map(({ name, node: member, type }): Field => ({
      name, optional: !!member.questionToken, doc: docOf(member), type: typeRef(type, tag(member, 'int') !== undefined),
    }));
    return [{ kind: 'object', name: node.name.text, fields, doc: docOf(node) }];
  });

  return { types, nativeModules, webModules, nativeEvents: events('NativeEvents'), webEvents: events('WebEvents') };

  function at(node: ts.Node, message: string): Error {
    const { line } = file.getLineAndCharacterOfPosition(node.getStart());
    return new Error(`contract.ts:${line + 1}: ${message}`);
  }
}

function docOf(node: ts.Node): string[] {
  const docs = ts.getJSDocCommentsAndTags(node).filter(ts.isJSDoc);
  const text = docs.map((d) => ts.getTextOfJSDocComment(d.comment) ?? '').join('\n').trim();
  return text ? text.split('\n') : [];
}

function tag(node: ts.Node, name: string): string | undefined {
  const found = ts.getJSDocTags(node).find((t) => t.tagName.text === name);
  return found && (ts.getTextOfJSDocComment(found.comment) ?? '');
}

/** The types an app never meets: only the shells read or write them. */
export function shellOnly(c: Contract): Set<string> {
  const byName = new Map(c.types.map((type) => [type.name, type]));
  const met = new Set<string>();
  const meet = (name: string | undefined): void => {
    const type = name === undefined ? undefined : byName.get(name);
    if (!type || met.has(type.name)) return;
    met.add(type.name);
    if (type.kind === 'object') for (const field of type.fields) meetRef(field.type);
  };
  const meetRef = (ref: TypeRef): void => (ref.kind === 'array' ? meetRef(ref.of) : 'name' in ref ? meet(ref.name) : undefined);
  for (const { params, result } of c.nativeModules.flatMap((module) => module.methods)) { meet(params); meet(result); }
  for (const { payload } of c.nativeEvents) meet(payload);
  meet('Manifest');
  return new Set([...byName.keys()].filter((name) => !met.has(name)));
}

export const camel = (s: string) => s.replace(/[-.]([a-z])/g, (_, c: string) => c.toUpperCase());
export const pascal = (s: string) => { const c = camel(s); return c[0].toUpperCase() + c.slice(1); };
