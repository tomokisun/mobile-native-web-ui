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
const BINARY = /\.(jar|png|webp)$/;

export const defaultNames = (folder: string): AppNames => {
  const slug = folder.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/^\d+/, '') || 'app';
  return { title: folder, id: `com.example.${slug}` };
};

export function checkId(id: string): void {
  if (!/^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*)+$/.test(id)) throw new Error(`アプリのID「${id}」は使えません。com.example.shop のように、英小文字と数字を点でつなぎます`);
}

/** Copies a part of the starter under the app's own names. `edit` may change or drop (`undefined`) a file. */
export function copyStarter(part: '' | 'ios' | 'android', target: string, { title, id }: AppNames, edit = (_file: string, text: string): string | undefined => text): void {
  const slug = id.split('.').at(-1)!;
  const type = slug[0].toUpperCase() + slug.slice(1);
  const rename = (text: string) => text
    .replaceAll('com.example.starter', id)
    .replaceAll('com/example/starter', id.replaceAll('.', '/'))
    .replaceAll('Starter', type).replaceAll('starter', slug);
  const escaped = title.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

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
    if (path === 'ios/project.yml') {
      text = replace(text, 'bundleIdPrefix: com.example\n', `bundleIdPrefix: ${id.slice(0, id.lastIndexOf('.'))}\n`);
      text = replace(text, '      properties:\n', `      properties:\n        CFBundleDisplayName: ${JSON.stringify(title)}\n`);
      text = replace(text, '    dependencies:\n      - package: MNWUI\n', `    settings:\n      PRODUCT_BUNDLE_IDENTIFIER: ${id}\n    dependencies:\n      - package: MNWUI\n`);
    }
    if (path.endsWith('main/AndroidManifest.xml')) text = replace(text, 'android:label="Starter"', `android:label="${escaped}"`);
    writeFileSync(to, rename(text).replaceAll(rename(escaped), escaped));
    if (path.endsWith('gradlew')) chmodSync(to, 0o755);
  }
}

/** The starter changes over time. An edit that no longer fits must fail, not do nothing. */
export function replace(text: string, from: string | RegExp, to: string): string {
  const next = text.replace(from, () => to);
  if (next === text) throw new Error(`ひな形に「${from}」がありません`);
  return next;
}
