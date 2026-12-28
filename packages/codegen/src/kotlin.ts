import { camel, pascal, shellOnly, type Contract, type Event, type Extension, type Field, type Module, type TypeRef } from './model.ts';

const RESERVED = new Set([
  'as', 'break', 'class', 'continue', 'do', 'else', 'false', 'for', 'fun', 'if', 'in', 'interface', 'is', 'null', 'object', 'package',
  'return', 'super', 'this', 'throw', 'true', 'try', 'typealias', 'typeof', 'val', 'var', 'when', 'while',
]);
const ident = (s: string) => (RESERVED.has(s) ? `\`${s}\`` : s);
// Comments nest in Kotlin, so the `/*` in `image/*` would open one.
const plain = (line: string) => line.replace(/\/\*/g, '/&#42;').replace(/\*\//g, '&#42;/');
const doc = (lines: string[], pad: string) =>
  lines.length === 0 ? '' : lines.length === 1 ? `${pad}/** ${plain(lines[0])} */\n` : `${pad}/**\n${lines.map((l) => `${pad} * ${plain(l)}\n`).join('')}${pad} */\n`;

/** The shell is another module, so `internal` would hide it from there too. */
const internal = (code: string) => code.replace(/^(?=(data|enum|sealed) class )/m, '@InternalMnwuiApi\n');

function typeName(t: TypeRef): string {
  switch (t.kind) {
    case 'string': return 'String';
    case 'double': return 'Double';
    case 'int': return 'Int';
    case 'boolean': return 'Boolean';
    case 'json': return 'Any?';
    case 'record': return 'JSONObject';
    case 'array': return `List<${typeName(t.of)}>`;
    default: return t.name;
  }
}

const kotlinType = (f: Field) => typeName(f.type) + (f.optional && f.type.kind !== 'json' ? '?' : '');

function read(f: Field): string {
  const t = f.type;
  const key = `"${f.name}"`;
  const suffix = f.optional ? 'OrNull' : '';
  const reader = (r: TypeRef): string => {
    switch (r.kind) {
      case 'object': case 'enum': return `${r.name}::fromJson`;
      default: return `JsonField::${r.kind}`;
    }
  };
  if (t.kind === 'json') return `JsonField.json(json, ${key})`;
  if (t.kind === 'array') return `JsonField.list${suffix}(json, ${key}, ${reader(t.of)})`;
  return `JsonField.read${suffix}(json, ${key}, ${reader(t)})`;
}

function write(f: Field): string {
  const t = f.type;
  const value = (v: string) => {
    if (t.kind === 'json') return `${v} ?: JSONObject.NULL`;
    if (t.kind === 'array') return `JSONArray(${v}${t.of.kind === 'object' ? '.map { it.toJson() }' : t.of.kind === 'enum' ? '.map { it.wire }' : ''})`;
    if (t.kind === 'object') return `${v}.toJson()`;
    if (t.kind === 'enum') return `${v}.wire`;
    return v;
  };
  return f.optional
    ? `        ${ident(f.name)}?.let { json.put("${f.name}", ${value('it')}) }`
    : `        json.put("${f.name}", ${value(ident(f.name))})`;
}

// Event classes can share a name with their payload, such as ScreenState.
const qualified = (type: string) => `dev.mnwui.contract.${type}`;

function eventClass(name: string, summary: string, events: Event[], direction: 'encode' | 'decode'): string {
  const base = direction === 'encode' ? `sealed class ${name}(val topic: String, val payload: JSONObject)` : `sealed class ${name}`;
  const cases = events.map((e) => {
    const parent = direction === 'encode' ? `${name}("${e.topic}", ${e.empty ? 'JSONObject()' : 'value.toJson()'})` : `${name}()`;
    return `${doc(e.doc, '    ')}    ${e.empty ? `class ${pascal(e.topic)}` : `class ${pascal(e.topic)}(val value: ${qualified(e.payload)})`} : ${parent}`;
  }).concat(direction === 'encode' ? [`    /** An event of the app itself. */\n    class Custom(topic: String, payload: JSONObject) : ${name}(topic, payload)`] : []).join('\n');
  const decode = direction === 'encode' ? '' : `

    companion object {
        /** Null for topics this shell does not know. */
        fun fromJson(topic: String, payload: JSONObject): ${name}? = when (topic) {
${events.map((e) => `            "${e.topic}" -> ${pascal(e.topic)}(${e.empty ? '' : `${qualified(e.payload)}.fromJson(payload)`})`).join('\n')}
            else -> null
        }
    }`;
  return `/** ${summary} */\n${base} {\n${cases}${decode}\n}`;
}

const head = (header: string, pkg: string, imports: string[]) =>
  `${header.split('\n').map((l) => `// ${l}`).join('\n')}\n\npackage ${pkg}\n\n${imports.map((name) => `import ${name}`).join('\n')}`;

const typesOf = (c: Pick<Contract, 'types'>, hidden = new Set<string>()) => c.types.map((t) => {
    if (t.kind === 'enum') {
      return `${doc(t.doc, '')}enum class ${t.name}(val wire: String) {
${t.values.map((v) => `    ${pascal(v)}("${v}"),`).join('\n')};

    companion object {
        fun fromJson(value: Any): ${t.name} =
            entries.firstOrNull { it.wire == value } ?: throw BridgeException("bad_params", "${t.name}: $value")
    }
}`;
    }
    return `${doc(t.doc, '')}data class ${t.name}(
${t.fields.map((f) => `${doc(f.doc, '    ')}    val ${ident(f.name)}: ${kotlinType(f)}${f.optional ? ' = null' : ''},`).join('\n')}
) {
    fun toJson(): JSONObject {
        val json = JSONObject()
${t.fields.map(write).join('\n')}
        return json
    }

    companion object {
        fun fromJson(value: Any): ${t.name} {
            val json = JsonField.record(value)
            return ${t.name}(
${t.fields.map((f) => `                ${ident(f.name)} = ${read(f)},`).join('\n')}
            )
        }
    }
}`;
}).map((code, i) => (hidden.has(c.types[i].name) ? internal(code) : code));

const methodsOf = (m: Module) => m.methods.map((x) =>
  `${doc(x.doc, '    ')}    suspend fun ${ident(x.name)}(${[x.params && `params: ${x.params}`, 'screen: ScreenHandle'].filter(Boolean).join(', ')})${x.result ? `: ${x.result}` : ''}`).join('\n');

/** The branches of a `when` over method names. */
const handlers = (m: Module, target: string, label: (name: string) => string) => m.methods.map((x) => {
  // `screen` is both a module and the caller.
  const call = `${target}${ident(x.name)}(${[x.params && `${x.params}.fromJson(params)`, 'screen'].filter(Boolean).join(', ')})`;
  return `            "${label(x.name)}" -> ${x.result ? `return ${call}.toJson()` : call}`;
}).join('\n');

/** Interfaces for an app's own modules. An app implements them and lists them in `ShellConfiguration.extensions`. */
export function generateKotlinExtension(c: Extension, header: string, pkg: string): string {
  const modules = c.nativeModules.map((m) => `interface ${m.name} : NativeExtension {
${methodsOf(m)}

    override val extensionName: String get() = "${m.key}"
    override val extensionVersions: Map<String, Int> get() = mapOf(${m.methods.map((x) => `"${x.name}" to ${x.version}`).join(', ')})

    override suspend fun dispatch(method: String, params: JSONObject, screen: ScreenHandle): JSONObject? {
        when (method) {
${handlers(m, 'this.', (name) => name)}
            else -> throw BridgeException("not_found", "${m.key}.$method")
        }
        return null
    }
}`);
  const events = c.nativeModules.flatMap((m) => {
    const own = c.nativeEvents.filter((e) => e.topic.startsWith(`${m.key}.`));
    if (own.length === 0) return [];
    return [`/** Events for \`Shell.send\`. */
object ${pascal(m.key)}Events {
${own.map((e) => `${doc(e.doc, '    ')}    fun ${ident(camel(e.topic.slice(m.key.length + 1)))}(${e.empty ? '' : `payload: ${e.payload}`}): NativeEvent =
        NativeEvent.Custom("${e.topic}", ${e.empty ? 'JSONObject()' : 'payload.toJson()'})`).join('\n\n')}
}`];
  });
  const body = [...typesOf(c), ...modules, ...events].join('\n\n');
  const uses = (name: string) => new RegExp(`\\b${name}\\b`).test(body);
  const support = ['BridgeException', 'JsonField', 'NativeEvent', 'NativeExtension', 'ScreenHandle'].filter(uses);
  const imports = [...[...support, ...c.imported].sort().map((name) => `dev.mnwui.contract.${name}`), ...['JSONArray', 'JSONObject'].filter(uses).map((name) => `org.json.${name}`)];
  return `${head(header, pkg, imports)}\n\n${body}\n`;
}

export function generateKotlin(c: Contract, header: string): string {
  const interfaces = c.nativeModules.map((m) => `interface ${m.name} {
${methodsOf(m)}
}`);

  const dispatch = `/** The handlers behind every web → native call. Replace a property to customise a module. */
class NativeModuleSet(
${c.nativeModules.map((m) => `    var ${m.key}: ${m.name},`).join('\n')}
) {
    suspend fun dispatch(method: String, params: JSONObject, screen: ScreenHandle): JSONObject? {
        when (method) {
${c.nativeModules.map((m) => handlers(m, `this.${m.key}.`, (name) => `${m.key}.${name}`)).join('\n')}
            else -> throw BridgeException("not_found", method)
        }
        return null
    }
}`;

  const webCalls = c.webModules.map((m) => `/** Native → web calls on \`${m.key}\`. */
@InternalMnwuiApi
class ${m.name}Calls(private val bridge: WebCaller) {
${m.methods.map((x) => {
    const call = `bridge.call("${m.key}", "${x.name}", ${x.params ? 'params.toJson()' : 'JSONObject()'})`;
    const start = `    suspend fun ${x.name}(${x.params ? `params: ${x.params}` : ''})`;
    return x.result ? `${start}: ${x.result} =\n        ${x.result}.fromJson(${call})` : `${start} {\n        ${call}\n    }`;
  }).join('\n\n')}
}`);

  const capabilities = `/** Capability versions announced to web bundles in the handshake. */
object ContractCapabilities {
    val versions: Map<String, Int> = mapOf(
${c.nativeModules.flatMap((m) => m.methods.map((x) => `        "${m.key}.${x.name}" to ${x.version},`)).join('\n')}
    )
}`;

  return [
    head(header, 'dev.mnwui.contract', ['org.json.JSONArray', 'org.json.JSONObject']),
    ...typesOf(c, shellOnly(c)), ...interfaces, dispatch, ...webCalls,
    eventClass('NativeEvent', 'Native → web events.', c.nativeEvents, 'encode'),
    internal(eventClass('WebEvent', 'Web → native events.', c.webEvents, 'decode')),
    capabilities,
  ].join('\n\n') + '\n';
}
