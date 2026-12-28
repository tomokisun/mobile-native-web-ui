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

/** An app's own modules, on top of the ones in the SDK. */
export type Extension = Pick<Contract, 'types' | 'nativeModules' | 'nativeEvents'> & {
  /** SDK types the file uses, which the generated code imports. */
  imported: string[];
};

/** What an extension may refer to and must not redefine. */
export type SdkNames = { modules: string[]; types: Record<string, 'object' | 'enum'> };

const SDK = '@mnwui/bridge';
const MAPS = ['NativeModules', 'WebModules', 'NativeEvents', 'WebEvents'];

export function parseContract(source: string): Contract {
  const reader = read('contract.ts', source, new Map());
  const nativeModules = reader.modules('NativeModules');
  const webModules = reader.modules('WebModules');
  const skip = new Set([...MAPS, 'EmptyPayload', ...nativeModules.map((m) => m.name), ...webModules.map((m) => m.name)]);
  return {
    types: reader.types((name) => !skip.has(name)),
    nativeModules, webModules, nativeEvents: reader.events('NativeEvents'), webEvents: reader.events('WebEvents'),
  };
}

/**
 * Reads the modules and events a file adds in `declare module '@mnwui/bridge'`. Only the types
 * they lead to count, so the rest of the file can hold ordinary code.
 */
export function parseExtension(fileName: string, source: string, sdk: SdkNames): Extension {
  const reader = read(fileName, source, new Map(Object.entries(sdk.types)));
  const nativeModules = reader.modules('NativeModules');
  const nativeEvents = reader.events('NativeEvents');
  if (nativeModules.length === 0) throw new Error(`${fileName}: no modules. Add them to NativeModules inside declare module '${SDK}'`);
  const keys = nativeModules.map((m) => m.key);
  for (const key of keys) {
    if (!/^[a-z][A-Za-z0-9]*$/.test(key)) throw new Error(`${fileName}: ${key} must be a camelCase module name`);
    if (sdk.modules.includes(key)) throw new Error(`${fileName}: the SDK already has a module named ${key}`);
  }
  for (const { topic } of nativeEvents) {
    if (!keys.some((key) => new RegExp(`^${key}\\.[a-z][A-Za-z0-9]*$`).test(topic))) {
      throw new Error(`${fileName}: the event ${topic} must be named after one of the file's modules, such as '${keys[0]}.changed'`);
    }
  }

  const used = new Set<string>();
  const visit = (name?: string): void => {
    if (!name || used.has(name)) return;
    used.add(name);
    for (const type of reader.types((n) => n === name)) if (type.kind === 'object') for (const field of type.fields) visitRef(field.type);
  };
  const visitRef = (type: TypeRef): void => {
    if (type.kind === 'array') visitRef(type.of);
    if (type.kind === 'object' || type.kind === 'enum') visit(type.name);
  };
  for (const { methods } of nativeModules) for (const method of methods) { visit(method.params); visit(method.result); }
  for (const event of nativeEvents) if (!event.empty) visit(event.payload);
  return {
    types: reader.types((name) => used.has(name)), nativeModules, nativeEvents,
    imported: [...used].filter((name) => reader.imported.has(name)).sort(),
  };
}

function read(fileName: string, source: string, sdkTypes: Map<string, 'object' | 'enum'>) {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true);
  const interfaces = new Map<string, ts.InterfaceDeclaration>();
  const aliases = new Map<string, ts.TypeAliasDeclaration>();
  const imported = new Map<string, 'object' | 'enum'>();
  /** `import type { Rect as Box }` would need a second name in the generated code, so names stay as they are. */
  const importTypes = (node: ts.ImportDeclaration) => {
    if (!ts.isStringLiteral(node.moduleSpecifier) || node.moduleSpecifier.text !== SDK) return;
    const bindings = node.importClause?.namedBindings;
    if (!bindings || !ts.isNamedImports(bindings)) return;
    for (const { name, propertyName } of bindings.elements) {
      const kind = sdkTypes.get(name.text);
      if (kind && !propertyName) imported.set(name.text, kind);
    }
  };

  for (const node of file.statements) {
    if (ts.isInterfaceDeclaration(node)) interfaces.set(node.name.text, node);
    if (ts.isTypeAliasDeclaration(node) && node.name.text !== 'Json') aliases.set(node.name.text, node);
    if (ts.isImportDeclaration(node)) importTypes(node);
    if (ts.isModuleDeclaration(node) && node.name.text === SDK && node.body && ts.isModuleBlock(node.body)) {
      for (const member of node.body.statements) if (ts.isInterfaceDeclaration(member)) interfaces.set(member.name.text, member);
    }
  }

  const isEnum = (name: string) => aliases.has(name) || imported.get(name) === 'enum';
  const isObject = (name: string) => interfaces.has(name) || imported.get(name) === 'object';
  const enumType = (node: ts.TypeAliasDeclaration): EnumType => {
    const members = ts.isUnionTypeNode(node.type) ? node.type.types : [node.type];
    const values = members.map((m) => {
      if (ts.isLiteralTypeNode(m) && ts.isStringLiteral(m.literal)) return m.literal.text;
      throw at(m, 'type aliases must be unions of string literals');
    });
    return { kind: 'enum', name: node.name.text, values, doc: docOf(node) };
  };

  function typeRef(node: ts.TypeNode, int: boolean): TypeRef {
    switch (node.kind) {
      case ts.SyntaxKind.StringKeyword: return { kind: 'string' };
      case ts.SyntaxKind.NumberKeyword: return { kind: int ? 'int' : 'double' };
      case ts.SyntaxKind.BooleanKeyword: return { kind: 'boolean' };
    }
    if (ts.isArrayTypeNode(node)) {
      const of = typeRef(node.elementType, int);
      if (of.kind === 'array' || of.kind === 'json') throw at(node, `${node.getText()} is not supported. Use Json, or an array of a named interface`);
      return { kind: 'array', of };
    }
    if (ts.isTypeReferenceNode(node)) {
      const name = node.typeName.getText();
      if (name === 'Json') return { kind: 'json' };
      if (name === 'Record') return { kind: 'record' };
      if (isEnum(name)) return { kind: 'enum', name };
      if (isObject(name)) return { kind: 'object', name };
    }
    throw at(node, `unsupported type ${node.getText()}. Use string, number, boolean, Json, Record<string, Json>, or a named interface or string union from this file, or an array of one`);
  }

  /** What crosses the bridge as a whole is always an object, so fields can be added to it later. */
  const objectName = (node: ts.TypeNode, what: string): string => {
    const name = node.getText();
    if (!isObject(name)) throw at(node, `${what} must be a named interface, not ${name}`);
    return name;
  };

  const properties = (name: string) => {
    const node = interfaces.get(name);
    if (!node) return [];
    if (node.heritageClauses || node.typeParameters) throw at(node, `${name} cannot extend another interface or take type parameters`);
    return node.members.map((m) => {
      if (!ts.isPropertySignature(m) || !m.type) throw at(m, 'expected a property');
      return { name: (m.name as ts.Identifier | ts.StringLiteral).text, node: m, type: m.type };
    });
  };

  const modules = (map: string): Module[] => properties(map).map(({ name: key, type }) => {
    const name = type.getText();
    const node = interfaces.get(name);
    if (!node) throw at(type, `${name} must be an interface in this file`);
    const methods = node.members.map((m): Method => {
      if (!ts.isMethodSignature(m) || !m.type) throw at(m, 'modules contain only methods');
      if (m.parameters.length > 1) throw at(m, 'methods take one parameter object');
      return {
        name: m.name.getText(),
        params: m.parameters[0]?.type && objectName(m.parameters[0].type, 'a parameter'),
        result: m.type.kind === ts.SyntaxKind.VoidKeyword ? undefined : objectName(m.type, 'a result'),
        version: Number(tag(m, 'version') ?? 1),
        doc: docOf(m),
      };
    });
    return { key, name, methods };
  });

  const events = (map: string): Event[] => properties(map).map(({ name, node, type }) => ({
    topic: name, payload: objectName(type, 'a payload'), empty: type.getText() === 'EmptyPayload', doc: docOf(node),
  }));

  // Keep declaration order so diffs of the generated files follow the contract.
  const types = (wanted: (name: string) => boolean) => file.statements.flatMap((node): (ObjectType | EnumType)[] => {
    if (ts.isTypeAliasDeclaration(node)) return aliases.has(node.name.text) && wanted(node.name.text) ? [enumType(node)] : [];
    if (!ts.isInterfaceDeclaration(node) || !wanted(node.name.text)) return [];
    const fields = properties(node.name.text).map(({ name, node: member, type }): Field => {
      // The generated types keep the message itself under this name.
      if (name === 'json' || !/^[A-Za-z_]\w*$/.test(name)) throw at(member, `a field cannot be named ${name}`);
      return { name, optional: !!member.questionToken, doc: docOf(member), type: typeRef(type, tag(member, 'int') !== undefined) };
    });
    return [{ kind: 'object', name: node.name.text, fields, doc: docOf(node) }];
  });

  return { modules, events, types, imported };

  function at(node: ts.Node, message: string): Error {
    const { line } = file.getLineAndCharacterOfPosition(node.getStart());
    return new Error(`${fileName}:${line + 1}: ${message}`);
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
  // `ShellConfiguration.manifest` and `Shell.language`.
  meet('Manifest');
  meet('ShellLanguage');
  return new Set([...byName.keys()].filter((name) => !met.has(name)));
}

/** Always an identifier: `tab-root` becomes `tabRoot` and `2d` becomes `_2d`. */
export const camel = (s: string) => s.replace(/[^A-Za-z0-9_]+(.?)/g, (_, c: string) => c.toUpperCase()).replace(/^(?=\d|$)/, '_');
export const pascal = (s: string) => { const c = camel(s); return c[0].toUpperCase() + c.slice(1); };
