// Lists the public declarations of Swift and Kotlin sources. It reads the text, so it runs where
// neither compiler does. What decides that a declaration is public is in the source in both languages.

/** Blanks out comments and what is inside strings. The length stays, so that positions in both texts agree. */
function blank(source) {
  let out = '';
  let i = 0;
  const skip = (end) => { out += source.slice(i, end).replace(/[^\n]/g, ' '); i = end; };
  /** The quotes stay, so that a line does not seem to end before its value. */
  const string = (end) => { skip(end - 1); out = `${out.slice(0, out.length - (end - 1 - from))}"${out.slice(out.length - (end - 1 - from) + 1)}"`; i = end; };
  let from = 0;
  while (i < source.length) {
    from = i;
    if (source.startsWith('//', i)) {
      const end = source.indexOf('\n', i);
      skip(end < 0 ? source.length : end);
    } else if (source.startsWith('/*', i)) {
      let depth = 1;
      let end = i + 2;
      for (; depth > 0 && end < source.length; end++) {
        if (source.startsWith('/*', end)) { depth++; end++; } else if (source.startsWith('*/', end)) { depth--; end++; }
      }
      skip(end);
    } else if (source.startsWith('"""', i)) {
      const end = source.indexOf('"""', i + 3);
      string(end < 0 ? source.length : end + 3);
    } else if (source[i] === '"') {
      let end = i + 1;
      let depth = 0; // of \( ) and ${ }, which may hold strings themselves
      while (end < source.length && (depth > 0 || source[end] !== '"')) {
        if (source.startsWith('\\(', end) || source.startsWith('${', end)) { depth++; end += 2; continue; }
        if (depth > 0) {
          if ('({'.includes(source[end])) depth++;
          else if (')}'.includes(source[end])) depth--;
          end++;
          continue;
        }
        end += source[end] === '\\' ? 2 : 1;
      }
      string(end + 1);
    } else if (/^'(\\.[^']*|[^'\\])'/.test(source.slice(i, i + 10))) {
      string(source.indexOf("'", i + (source[i + 1] === '\\' ? 3 : 2)) + 1);
    } else {
      out += source[i++];
    }
  }
  return out;
}

const OPEN = { '(': ')', '[': ']', '{': '}' };

/** The position after the bracket that closes the one at `start`. */
function closing(text, start) {
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    if (OPEN[text[i]]) depth++;
    else if (')]}'.includes(text[i]) && --depth === 0) return i + 1;
  }
  throw new Error(`unbalanced ${text[start]}`);
}

/** Splits a body into statements of the form `{ head, body }`, both as [start, end]. */
function* statements(text, start, end) {
  let i = start;
  while (i < end) {
    while (i < end && /[\s;,]/.test(text[i])) i++;
    if (i >= end) return;
    const from = i;
    let body;
    for (; i < end; i++) {
      const c = text[i];
      if (c === '(' || c === '[') i = closing(text, i) - 1;
      else if (c === '{') { body = [i + 1, closing(text, i) - 1]; break; }
      else if (c === ';') break;
      else if (c === '\n') {
        const head = text.slice(from, i).trimEnd();
        const onlyAnnotations = /^(@[\w.:]+(\([^\n]*\))?\s*)+$/.test(head);
        const continues = /^\s*(\)|:|\{|where\b|->|=(?!=)|\?|\.|&&|\|\|)/.test(text.slice(i, i + 200));
        if (!onlyAnnotations && !continues && !/([:,=(]|->|\bby)$/.test(head)) break;
      }
    }
    yield { head: [from, i], body };
    i = body ? body[1] + 1 : i;
  }
}

const tidy = (code) => code.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ').replace(/\s+/g, ' ')
  .replace(/([([]) /g, '$1').replace(/,? ([)\]])/g, '$1').trim();

/** Cuts ` = …` off, outside of brackets. */
function withoutValue(source, text) {
  for (let i = 0; i < text.length; i++) {
    if ('([{'.includes(text[i])) i = closing(text, i) - 1;
    else if (text[i] === '=' && text[i - 1] === ' ' && text[i + 1] !== '=') return source.slice(0, i);
  }
  return source;
}

/** What a property is without a type annotation shows only in its value. */
const hasType = (text) => /\b(?:val|var|let)\s+(?:<.*?>\s*)?[\w.]+\s*:/.test(text);

const SWIFT = /^((?:@\w+(?:\([^)]*\))?\s+|(?:public|open|package|internal|fileprivate|private|final|static|class|nonisolated|override|convenience|required|weak|unowned|lazy|mutating|indirect|(?:private|internal|fileprivate)\(set\))\s+)*)(struct|class|enum|protocol|actor|extension|func|var|let|init|subscript|case|typealias|associatedtype)\b/;

export function swift(source) {
  const text = blank(source).replace(/^[ \t]*#.*$/gm, (line) => ' '.repeat(line.length));
  const lines = [];
  const walk = (start, end, depth, within) => {
    for (const { head: [from, to], body } of statements(text, start, end)) {
      const head = text.slice(from, to);
      const match = SWIFT.exec(head);
      if (!match) continue;
      const [, modifiers, kind] = match;
      const container = /^(struct|class|enum|protocol|actor|extension)$/.test(kind);
      const isPublic = /\b(public|open)\b(?!\()/.test(modifiers);
      const inherits = within === 'protocol' || (within === 'enum' && kind === 'case') || within === 'public extension';
      if (kind !== 'extension' && !isPublic && !(inherits && !/\b(private|fileprivate|internal)\s/.test(modifiers))) continue;
      const code = source.slice(from, to);
      if (container) {
        const at = lines.length;
        const [first, last] = body;
        walk(first, last, depth + 1, kind === 'extension' && isPublic ? 'public extension' : kind);
        if (kind !== 'extension' || lines.length > at) lines.splice(at, 0, { depth, code: tidy(code), container });
        continue;
      }
      const property = kind === 'var' || kind === 'let';
      let shown = !property || hasType(head) ? withoutValue(code, head) : code;
      if (property && body && !/ =\s/.test(head)) {
        shown += /\bset\b/.test(text.slice(...body)) || /\b(didSet|willSet)\b/.test(text.slice(...body)) ? ' { get set }' : ' { get }';
      }
      if (kind === 'subscript') shown += /\bset\b/.test(text.slice(...body)) ? ' { get set }' : ' { get }';
      lines.push({ depth, code: tidy(shown) });
    }
  };
  walk(0, text.length, 0);
  return lines;
}

const KOTLIN = /^((?:@[\w.:]+(?:\([^)]*\))?\s+|(?:public|internal|private|protected|open|final|abstract|sealed|data|enum|annotation|value|inner|inline|suspend|override|operator|infix|const|lateinit|tailrec|external|companion|fun(?=\s+interface))\s+)*)(class|interface|object|fun|val|var|typealias|constructor)\b/;
const HIDDEN = /\b(internal|private)\s|@Internal\w*/;

export function kotlin(source) {
  const text = blank(source);
  const lines = [];
  const walk = (start, end, depth, within) => {
    let property; // the last one, for its setter on the next line
    for (const { head: [from, to], body } of statements(text, start, end)) {
      const head = text.slice(from, to);
      if (property && /^(internal|private|protected)\s+set\b/.test(head)) property.code = property.code.replace(/\bvar\b/, 'val');
      const match = KOTLIN.exec(head);
      if (!match) {
        // Entries of an enum come before everything else in it.
        const entry = within === 'enum' && !property && /^[A-Z]\w*/.exec(head);
        if (entry) for (const [name] of head.replace(/\([^)]*\)/g, '').matchAll(/\b[A-Z]\w*/g)) lines.push({ depth, code: name });
        continue;
      }
      const [, modifiers, kind] = match;
      property = undefined;
      if (HIDDEN.test(modifiers)) continue;
      const code = source.slice(from, to);
      if (/^(class|interface|object)$/.test(kind)) {
        const at = lines.length;
        const constructor = /(?<!\w)(internal|private|@Internal\w*)\s+constructor\s*\(/.exec(head);
        let shown = code;
        if (constructor) {
          // Nobody outside can call it, but its properties can be read.
          const open = constructor.index + constructor[0].length - 1;
          const close = closing(head, open);
          shown = code.slice(0, constructor.index) + code.slice(close);
          for (const parameter of splitParameters(code.slice(open + 1, close - 1), head.slice(open + 1, close - 1))) {
            if (/^(override\s+)?va[lr]\b/.test(tidy(parameter))) lines.push({ depth: depth + 1, code: tidy(parameter) });
          }
        } else {
          shown = shown.replace(/\b(private|internal)\s+va[lr]\s+/g, '');
        }
        if (body) walk(...body, depth + 1, /\benum\b/.test(modifiers) ? 'enum' : kind);
        if (/\bcompanion\b/.test(modifiers) && lines.length === at) continue;
        lines.splice(at, 0, { depth, code: tidy(shown), container: true });
        continue;
      }
      const value = kind === 'val' || kind === 'var';
      if (kind === 'fun' && / =\s/.test(withoutParameters(head)) && !/\)\s*:/.test(withoutParameters(head)) && !/\boverride\b/.test(modifiers)) {
        lines.push({ depth, code: tidy(withoutValue(code, head)), untyped: true });
        continue;
      }
      const shown = value && !hasType(head) ? code.replace(/\s+get\(\)[\s\S]*/, '') : withoutValue(code.replace(/\s+get\(\)[\s\S]*/, ''), head);
      const line = { depth, code: tidy(shown), untyped: value && /\bget\(\)/.test(head) && !hasType(head) };
      lines.push(line);
      if (value) property = line;
    }
  };
  walk(0, text.length, 0);
  return lines;
}

const withoutParameters = (head) => {
  const open = head.indexOf('(');
  return open < 0 ? head : `()${head.slice(closing(head, open))}`.replace('()', ')');
};

function splitParameters(source, text) {
  const parts = [];
  let from = 0;
  let generics = 0;
  for (let i = 0; i <= text.length; i++) {
    if (i < text.length && '([{'.includes(text[i])) i = closing(text, i) - 1;
    else if (text[i] === '<') generics++;
    else if (text[i] === '>' && text[i - 1] !== '-') generics--;
    else if (i === text.length || (text[i] === ',' && generics === 0)) { parts.push(source.slice(from, i).trim()); from = i + 1; }
  }
  return parts.filter(Boolean);
}
