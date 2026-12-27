import { pascal, shellOnly, type Contract, type Event, type Field, type TypeRef } from './model.ts';

const doc = (lines: string[], pad: string) =>
  lines.length === 0 ? '' : lines.length === 1 ? `${pad}/** ${lines[0]} */\n` : `${pad}/**\n${lines.map((l) => `${pad} * ${l}\n`).join('')}${pad} */\n`;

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
    ? `        ${f.name}?.let { json.put("${f.name}", ${value('it')}) }`
    : `        json.put("${f.name}", ${value(f.name)})`;
}

// Event classes can share a name with their payload, such as ScreenState.
const qualified = (type: string) => `dev.mnwui.contract.${type}`;

function eventClass(name: string, summary: string, events: Event[], direction: 'encode' | 'decode'): string {
  const base = direction === 'encode' ? `sealed class ${name}(val topic: String, val payload: JSONObject)` : `sealed class ${name}`;
  const cases = events.map((e) => {
    const parent = direction === 'encode' ? `${name}("${e.topic}", ${e.empty ? 'JSONObject()' : 'value.toJson()'})` : `${name}()`;
    return `${doc(e.doc, '    ')}    ${e.empty ? `class ${pascal(e.topic)}` : `class ${pascal(e.topic)}(val value: ${qualified(e.payload)})`} : ${parent}`;
  }).join('\n');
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

export function generateKotlin(c: Contract, header: string): string {
  const hidden = shellOnly(c);
  const types = c.types.map((t) => {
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
${t.fields.map((f) => `${doc(f.doc, '    ')}    val ${f.name}: ${kotlinType(f)}${f.optional ? ' = null' : ''},`).join('\n')}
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
${t.fields.map((f) => `                ${f.name} = ${read(f)},`).join('\n')}
            )
        }
    }
}`;
  }).map((code, i) => (hidden.has(c.types[i].name) ? internal(code) : code));

  const interfaces = c.nativeModules.map((m) => `interface ${m.name} {
${m.methods.map((x) => `${doc(x.doc, '    ')}    suspend fun ${x.name}(${[x.params && `params: ${x.params}`, 'screen: ScreenHandle'].filter(Boolean).join(', ')})${x.result ? `: ${x.result}` : ''}`).join('\n')}
}`);

  const dispatch = `/** The handlers behind every web → native call. Replace a property to customise a module. */
class NativeModuleSet(
${c.nativeModules.map((m) => `    var ${m.key}: ${m.name},`).join('\n')}
) {
    suspend fun dispatch(method: String, params: JSONObject, screen: ScreenHandle): JSONObject? {
        when (method) {
${c.nativeModules.flatMap((m) => m.methods.map((x) => {
    // `screen` is both a module and the caller.
    const call = `this.${m.key}.${x.name}(${[x.params && `${x.params}.fromJson(params)`, 'screen'].filter(Boolean).join(', ')})`;
    return `            "${m.key}.${x.name}" -> ${x.result ? `return ${call}.toJson()` : call}`;
  })).join('\n')}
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
    const head = `    suspend fun ${x.name}(${x.params ? `params: ${x.params}` : ''})`;
    return x.result ? `${head}: ${x.result} =\n        ${x.result}.fromJson(${call})` : `${head} {\n        ${call}\n    }`;
  }).join('\n\n')}
}`);

  const capabilities = `/** Capability versions announced to web bundles in the handshake. */
object ContractCapabilities {
    val versions: Map<String, Int> = mapOf(
${c.nativeModules.flatMap((m) => m.methods.map((x) => `        "${m.key}.${x.name}" to ${x.version},`)).join('\n')}
    )
}`;

  return [
    `${header.split('\n').map((l) => `// ${l}`).join('\n')}\n\npackage dev.mnwui.contract\n\nimport org.json.JSONArray\nimport org.json.JSONObject`,
    ...types, ...interfaces, dispatch, ...webCalls,
    eventClass('NativeEvent', 'Native → web events.', c.nativeEvents, 'encode'),
    internal(eventClass('WebEvent', 'Web → native events.', c.webEvents, 'decode')),
    capabilities,
  ].join('\n\n') + '\n';
}
