import { camel, shellOnly, type Contract, type Event, type Extension, type Field, type Module, type TypeRef } from './model.ts';

const RESERVED = new Set([
  'as', 'associatedtype', 'break', 'case', 'catch', 'class', 'continue', 'default', 'defer', 'deinit', 'do', 'else', 'enum', 'extension',
  'fallthrough', 'false', 'fileprivate', 'for', 'func', 'guard', 'if', 'import', 'in', 'init', 'inout', 'internal', 'is', 'let', 'nil',
  'operator', 'private', 'protocol', 'public', 'repeat', 'return', 'self', 'static', 'struct', 'subscript', 'super', 'switch', 'throw',
  'throws', 'true', 'try', 'typealias', 'var', 'where', 'while',
]);
const ident = (s: string) => (RESERVED.has(s) ? `\`${s}\`` : s);
const doc = (lines: string[], pad: string) => lines.map((l) => `${pad}/// ${l}\n`).join('');

/** Without the word a declaration is only seen inside the package. */
const internal = (code: string) => code.replace(/^( *)public /gm, '$1');

function typeName(t: TypeRef): string {
  switch (t.kind) {
    case 'string': return 'String';
    case 'double': return 'Double';
    case 'int': return 'Int';
    case 'boolean': return 'Bool';
    case 'json': return 'Any';
    case 'record': return '[String: Any]';
    case 'array': return `[${typeName(t.of)}]`;
    default: return t.name;
  }
}

function read(f: Field): string {
  const t = f.type;
  const key = `"${f.name}"`;
  const suffix = f.optional ? 'IfPresent' : '';
  if (t.kind === 'json') return f.optional ? `json[${key}]` : `json[${key}] ?? NSNull()`;
  if (t.kind === 'array' && (t.of.kind === 'object' || t.of.kind === 'enum')) return `try JSONField.array${suffix}(json, ${key}, ${typeName(t.of)}.self)`;
  if (t.kind === 'object' || t.kind === 'enum') return `try JSONField.model${suffix}(json, ${key}, ${t.name}.self)`;
  return `try JSONField.value${suffix}(json, ${key})`;
}

function write(f: Field): string {
  const name = ident(f.name);
  const t = f.type;
  const value = (v: string) => {
    if (t.kind === 'array' && (t.of.kind === 'object' || t.of.kind === 'enum')) return `${v}.map(\\.jsonValue)`;
    if (t.kind === 'object' || t.kind === 'enum') return `${v}.jsonValue`;
    return v;
  };
  return f.optional
    ? `        if let ${name} { json["${f.name}"] = ${value(name)} }`
    : `        json["${f.name}"] = ${value(name)}`;
}

function eventEnum(name: string, summary: string, events: Event[], direction: 'encode' | 'decode'): string {
  const cases = events.map((e) => `${doc(e.doc, '    ')}    case ${camel(e.topic)}${e.empty ? '' : `(${e.payload})`}`)
    .concat(direction === 'encode' ? ['    /// An event of the app itself.\n    case custom(topic: String, payload: [String: Any])'] : []).join('\n');
  const body = direction === 'encode'
    ? `    public var topic: String {
        switch self {
${events.map((e) => `        case .${camel(e.topic)}: return "${e.topic}"`).join('\n')}
        case .custom(let topic, _): return topic
        }
    }

    public var payload: [String: Any] {
        switch self {
${events.map((e) => (e.empty ? `        case .${camel(e.topic)}: return [:]` : `        case .${camel(e.topic)}(let payload): return payload.json`)).join('\n')}
        case .custom(_, let payload): return payload
        }
    }`
    : `    /// \`nil\` for topics this shell does not know.
    public init?(topic: String, payload: [String: Any]) throws {
        switch topic {
${events.map((e) => `        case "${e.topic}": self = .${camel(e.topic)}${e.empty ? '' : `(try ${e.payload}(json: payload))`}`).join('\n')}
        default: return nil
        }
    }`;
  return `/// ${summary}\npublic enum ${name} {\n${cases}\n\n${body}\n}`;
}

const signature = (m: Module['methods'][number], context: boolean) =>
  `func ${ident(m.name)}(${[m.params && `_ params: ${m.params}`, context && 'from screen: ScreenHandle'].filter(Boolean).join(', ')}) async throws${m.result ? ` -> ${m.result}` : ''}`;

const comment = (header: string) => header.split('\n').map((l) => `// ${l}`).join('\n');

const typesOf = (c: Pick<Contract, 'types'>, hidden = new Set<string>()) => c.types.map((t) => {
    if (t.kind === 'enum') {
      return `${doc(t.doc, '')}public enum ${t.name}: String, CaseIterable, Sendable, JSONEnum {
${t.values.map((v) => `    case ${ident(camel(v))}${camel(v) === v ? '' : ` = "${v}"`}`).join('\n')}
}`;
    }
    const swiftType = (f: Field) => typeName(f.type) + (f.optional ? '?' : '');
    return `${doc(t.doc, '')}public struct ${t.name}: JSONModel {
${t.fields.map((f) => `${doc(f.doc, '    ')}    public var ${ident(f.name)}: ${swiftType(f)}`).join('\n')}

    public init(${t.fields.map((f) => `${f.name}: ${swiftType(f)}${f.optional ? ' = nil' : ''}`).join(', ')}) {
${t.fields.map((f) => `        self.${f.name} = ${ident(f.name)}`).join('\n')}
    }

    public init(json: [String: Any]) throws {
${t.fields.map((f) => `        ${f.name === 'json' ? 'self.' : ''}${ident(f.name)} = ${read(f)}`).join('\n')}
    }

    public var json: [String: Any] {
        var json: [String: Any] = [:]
${t.fields.map(write).join('\n')}
        return json
    }
}`;
}).map((code, i) => (hidden.has(c.types[i].name) ? internal(code) : code));

const protocol = (m: Module, parent: string) => `@MainActor
public protocol ${m.name}: ${parent} {
${m.methods.map((x) => `${doc(x.doc, '    ')}    ${signature(x, true)}`).join('\n')}
}`;

/** The cases of a `switch` over method names. */
const handlers = (m: Module, target: string, label: (name: string) => string) => m.methods.map((x) => {
  // `screen` is both a module and the caller.
  const call = `try await ${target}${ident(x.name)}(${[x.params && `${x.params}(json: params)`, 'from: screen'].filter(Boolean).join(', ')})`;
  return `        case "${label(x.name)}":\n            ${x.result ? `return ${call}.json` : `${call}\n            return nil`}`;
}).join('\n');

/** Protocols for an app's own modules. An app implements them and lists them in `ShellConfiguration.extensions`. */
export function generateSwiftExtension(c: Extension, header: string): string {
  const modules = c.nativeModules.map((m) => `${protocol(m, 'NativeExtension')}

extension ${m.name} {
    public var extensionName: String { "${m.key}" }
    public var extensionVersions: [String: Int] { [${m.methods.map((x) => `"${x.name}": ${x.version}`).join(', ') || ':'}] }

    public func dispatch(_ method: String, _ params: [String: Any], from screen: ScreenHandle) async throws -> [String: Any]? {
        switch method {
${handlers(m, 'self.', (name) => name)}
        default:
            throw BridgeError(code: "not_found", message: "${m.key}.\\(method)")
        }
    }
}`);
  const events = c.nativeEvents.length === 0 ? [] : [`extension NativeEvent {
${c.nativeEvents.map((e) => `${doc(e.doc, '    ')}    public static ${e.empty
    ? `var ${camel(e.topic)}: NativeEvent { .custom(topic: "${e.topic}", payload: [:]) }`
    : `func ${camel(e.topic)}(_ payload: ${e.payload}) -> NativeEvent { .custom(topic: "${e.topic}", payload: payload.json) }`}`).join('\n')}
}`];
  return [`${comment(header)}\n\nimport Foundation\nimport MNWUI`, ...typesOf(c), ...modules, ...events].join('\n\n') + '\n';
}

export function generateSwift(c: Contract, header: string): string {
  const dispatch = `/// The handlers behind every web → native call. Replace a property to customise a module.
@MainActor
public struct NativeModuleSet {
${c.nativeModules.map((m) => `    public var ${m.key}: ${m.name}`).join('\n')}

    public init(${c.nativeModules.map((m) => `${m.key}: ${m.name}`).join(', ')}) {
${c.nativeModules.map((m) => `        self.${m.key} = ${m.key}`).join('\n')}
    }

    func dispatch(_ method: String, _ params: [String: Any], from screen: ScreenHandle) async throws -> [String: Any]? {
        switch method {
${c.nativeModules.map((m) => handlers(m, `self.${m.key}.`, (name) => `${m.key}.${name}`)).join('\n')}
        default:
            throw BridgeError(code: "not_found", message: method)
        }
    }
}`;

  const webCalls = c.webModules.map((m) => `/// Native → web calls on \`${m.key}\`.
@MainActor
struct ${m.name}Calls {
    let bridge: Bridge
${m.methods.map((x) => `
    ${signature(x, false)} {
        ${x.result ? 'let json = ' : '_ = '}try await bridge.call("${m.key}", "${x.name}"${x.params ? ', params.json' : ''})${x.result ? `\n        return try ${x.result}(json: json)` : ''}
    }`).join('\n')}
}`);

  const capabilities = `/// Capability versions announced to web bundles in the handshake.
public enum ContractCapabilities {
    public static let versions: [String: Int] = [
${c.nativeModules.flatMap((m) => m.methods.map((x) => `        "${m.key}.${x.name}": ${x.version},`)).join('\n')}
    ]
}`;

  return [
    `${comment(header)}\n\nimport Foundation`,
    ...typesOf(c, shellOnly(c)), ...c.nativeModules.map((m) => protocol(m, 'AnyObject')), dispatch, ...webCalls,
    eventEnum('NativeEvent', 'Native → web events.', c.nativeEvents, 'encode'),
    internal(eventEnum('WebEvent', 'Web → native events.', c.webEvents, 'decode')),
    capabilities,
  ].join('\n\n') + '\n';
}

