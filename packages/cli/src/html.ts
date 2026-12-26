import { existsSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';

export interface Page {
  html: string;
  /** Style sheets that Vite has to build, from the web app. */
  styles: string[];
  notes: string[];
}

const page = (htmlAttributes: string, head: string[], bodyAttributes: string, root: string, before: string[]) => `<!doctype html>
<html${htmlAttributes}>
  <head>
    <meta charset="utf-8" />
${head.map((tag) => `    ${tag}\n`).join('')}  </head>
  <body${bodyAttributes}>
    ${root}
${before.map((tag) => `    ${tag}\n`).join('')}    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`;

const attribute = (tag: string, name: string) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag)?.slice(1).find((v) => v !== undefined);
const attributesOf = (html: string, name: string) => new RegExp(`<${name}((?:\\s[^>]*)?)>`, 'i').exec(html)?.[1].replace(/\s+/g, ' ').trimEnd() ?? '';
const isExternal = (url: string) => /^(https?:)?\/\//.test(url);

/**
 * The page of the app, with what the page of the web app sets up before its code runs: fonts,
 * styles, scripts, and the attributes of `<html>` and `<body>`. Icons and what is for search
 * engines stay behind.
 */
export function appPage(root: string, publicDir = 'public'): Page {
  const file = ['index.html', 'public/index.html'].map((path) => join(root, path)).find(existsSync);
  if (!file) return { html: page(' lang="ja"', [], '', '<div id="root"></div>', []), styles: [], notes: [] };
  const html = readFileSync(file, 'utf8').replace(/<!--(?!\[)[\s\S]*?-->/g, '').replace(/<noscript[\s\S]*?<\/noscript>/gi, '').replaceAll('%PUBLIC_URL%', '');
  const bodyAt = html.search(/<body[\s>]/i);
  const head: string[] = [];
  const before: string[] = [];
  const styles: string[] = [];
  const notes: string[] = [];

  /** From the root of the app, where the public files are. */
  const local = (url: string) => posix.join('/', url);
  const isPublic = (url: string) => existsSync(join(root, publicDir, local(url).split(/[?#]/)[0]));

  for (const { 0: tag, index } of html.matchAll(/<link\b[^>]*>|<style\b[^>]*>[\s\S]*?<\/style>|<script\b[^>]*>[\s\S]*?<\/script>/gi)) {
    const name = /^<(\w+)/.exec(tag)![1].toLowerCase();
    const url = attribute(tag, name === 'link' ? 'href' : 'src');
    if (name === 'link' && !/stylesheet|preconnect|dns-prefetch|preload/i.test(attribute(tag, 'rel') ?? '')) continue;
    // The entry. `mobile/web` has one of its own.
    if (name === 'script' && attribute(tag, 'type') === 'module' && (url === undefined || !isExternal(url)) && (url === undefined ? /import/.test(tag) : !isPublic(url))) {
      if (url === undefined) notes.push('index.html の中に直接書いたモジュールは写していません。必要なら mobile/web/src/main.tsx に移してください');
      continue;
    }
    if (url !== undefined && !isExternal(url) && !/^data:/.test(url) && !isPublic(url)) {
      const path = posix.join('.', `./${url.split(/[?#]/)[0]}`);
      if (name === 'link' && /stylesheet/i.test(attribute(tag, 'rel') ?? '') && existsSync(join(root, path))) { styles.push(path); continue; }
      notes.push(`index.html の ${url} は public フォルダにないので、写していません。必要なら mobile/web/index.html に足してください`);
      continue;
    }
    const text = url === undefined || isExternal(url) ? tag : tag.replace(url, local(url));
    (index < bodyAt || bodyAt < 0 ? head : before).push(text);
  }

  const container = /<div\b[^>]*\bid\s*=\s*["']?[\w-]+["']?[^>]*>/i.exec(html.slice(Math.max(bodyAt, 0)))?.[0];
  const id = container && attribute(container, 'id');
  if (id && id !== 'root') notes.push(`アプリの部品は id が "${id}" ではなく "root" の要素に入ります。CSSで #${id} を使っていたら直してください`);
  const element = container ? `${container.replace(/\s+/g, ' ').replace(/(\bid\s*=\s*)(["']?)[\w-]+\2/i, 'id="root"')}</div>` : '<div id="root"></div>';
  if (head.some((tag) => isExternal(attribute(tag, 'href') ?? attribute(tag, 'src') ?? ''))) {
    notes.push('index.html で読み込んでいる外部のフォントやスクリプトは、通信がないと使えません。アプリに同梱すると起動も速くなります');
  }
  return { html: page(attributesOf(html, 'html') || ' lang="ja"', head, attributesOf(html, 'body'), element, before), styles, notes };
}
