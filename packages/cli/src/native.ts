import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export interface AppNames {
  /** Shown under the icon. */
  title: string;
  /** Bundle identifier on iOS and application ID on Android. */
  id: string;
}

/** Packed next to `dist`; inside the repository the starter itself. */
const TEMPLATE = [join(import.meta.dirname, '../template'), join(import.meta.dirname, '../../../examples/starter')].find(existsSync)!;
const BUILT = /(^|\/)(node_modules|dist|build|DerivedData|\.gradle|\.kotlin)(\/|$)|\.xcodeproj|package-lock\.json|Info\.plist/;
const XML_TITLE = '\0xml\0';
const YAML_TITLE = '\0yaml\0';
const ID_PREFIX = '\0prefix\0';
/** An app module of this name would hide a type the starter uses. */
const TAKEN = new Set(['shell', 'session', 'mnwui', 'swiftui', 'uikit', 'foundation', 'swift']);
const KEYWORD = /(^|\.)(as|break|class|continue|do|else|false|for|fun|if|in|interface|is|null|object|package|return|super|this|throw|true|try|typealias|typeof|val|var|when|while|abstract|case|default|enum|final|import|int|native|new|private|public|static|switch|void)(\.|$)/;
const BINARY = /\.(jar|png|webp)$/;

export const defaultNames = (folder: string): AppNames => {
  const slug = folder.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/^\d+/, '') || 'app';
  return { title: folder, id: `com.example.${slug}` };
};

export function checkId(id: string): void {
  if (!/^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*)+$/.test(id) || KEYWORD.test(id)) throw new Error(`アプリのID「${id}」は使えません。com.example.shop のように、英小文字と数字を点でつなぎます(newなど、KotlinやJavaの予約語は使えません)`);
}

/** Copies a part of the starter under the app's own names. `edit` may change or drop (`undefined`) a file. */
export function copyStarter(part: '' | 'ios' | 'android', target: string, { title, id }: AppNames, edit = (_file: string, text: string): string | undefined => text): void {
  const slug = id.split('.').at(-1)!;
  const type = slug[0].toUpperCase() + slug.slice(1) + (TAKEN.has(slug) ? 'App' : '');
  const names: Record<string, string> = {
    'com.example.starter': id, 'com/example/starter': id.replaceAll('.', '/'), Starter: type, starter: slug,
    [XML_TITLE]: title.replace(/[&<>"'\\@?]/g, (c) => (/[\\'@?]/.test(c) ? `\\${c}` : `&#${c.charCodeAt(0)};`)),
    [YAML_TITLE]: JSON.stringify(title),
    [ID_PREFIX]: id.slice(0, id.lastIndexOf('.')),
  };
  // In one pass, so that a new name is never renamed again.
  const rename = (text: string) => text.replace(/com\.example\.starter|com\/example\/starter|Starter|starter|\0\w+\0/g, (name) => names[name]);

  const source = join(TEMPLATE, part);
  for (const file of readdirSync(source, { recursive: true, withFileTypes: true })) {
    if (!file.isFile()) continue;
    const from = join(file.parentPath, file.name);
    const path = from.slice(TEMPLATE.length + 1).replaceAll('\\', '/');
    if (BUILT.test(path)) continue;
    const to = join(target, rename(path).replace(/(^|\/)gitignore$/, '$1.gitignore'));
    mkdirSync(dirname(to), { recursive: true });
    if (BINARY.test(path)) { cpSync(from, to); continue; }
    let text = edit(path, readFileSync(from, 'utf8'));
    if (text === undefined) continue;
    // The starter is tried with the newest packages. An app wants the same ones every time.
    if (/(^|\/)\.?gitignore$/.test(path)) text = replace(text, 'package-lock.json\n', '*.local\n');
    if (path === 'ios/project.yml') {
      text = replace(text, 'bundleIdPrefix: com.example\n', `bundleIdPrefix: ${ID_PREFIX}\n`);
      text = replace(text, '      properties:\n', `      properties:\n        CFBundleDisplayName: ${YAML_TITLE}\n`);
      text = replace(text, '    dependencies:\n      - package: MNWUI\n', `    settings:\n      PRODUCT_BUNDLE_IDENTIFIER: com.example.starter\n    dependencies:\n      - package: MNWUI\n`);
    }
    if (path.endsWith('main/AndroidManifest.xml')) text = replace(text, 'android:label="Starter"', `android:label="${XML_TITLE}"`);
    writeFileSync(to, rename(text));
    if (path.endsWith('gradlew')) chmodSync(to, 0o755);
  }
}

/** The starter changes over time. An edit that no longer fits must fail, not do nothing. */
export function replace(text: string, from: string | RegExp, to: string): string {
  if (text.search(from instanceof RegExp ? from : from.replace(/[^\w\s]/g, '\\$&')) < 0) throw new Error(`ひな形に「${from}」がありません`);
  return text.replace(from, () => to);
}
