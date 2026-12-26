// Makes dist/index.html, the whole site in one page, and dist/samples.html, the page each screen
// of a sample runs in. The text comes from docs/, the samples and their code from samples/.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { Marked } from 'marked';
import { createHighlighter } from 'shiki';
import { build } from 'vite';
import { read, SAMPLES, SITE, slug } from '../tools/docs.mjs';
import { readScreenMeta } from '../packages/vite/src/screenMeta.ts';

const here = import.meta.dirname;
const REPOSITORY = 'https://github.com/tomokisun/mobile-native-web-ui/blob/main/';
const escape = (text) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const fill = (template, values) => template.replace(/<!--(\w+)-->/g, (_, name) => values[name]);

// ---- Text ----

const highlighter = await createHighlighter({
  themes: ['github-light-high-contrast', 'github-dark-high-contrast'],
  langs: ['tsx', 'ts', 'css', 'html', 'json', 'sh', 'swift', 'kotlin', 'xml'],
});
/** A part of a file is shown without the indent it has there. */
const dedent = (code) => {
  const lines = code.replace(/\n$/, '').split('\n');
  const indent = Math.min(...lines.filter((line) => line.trim()).map((line) => line.search(/\S/)));
  return lines.map((line) => line.slice(indent)).join('\n');
};
const highlight = (code, lang) => `<div class="code">${highlighter.codeToHtml(dedent(code), {
  lang: highlighter.getLoadedLanguages().includes(lang) ? lang : 'text',
  themes: { light: 'github-light-high-contrast', dark: 'github-dark-high-contrast' },
  defaultColor: 'light-dark()',
})}<button type="button" class="copy">コピー</button></div>`;

const docs = SITE.flatMap(({ docs }) => docs);
const idOf = (doc) => (doc === 'docs/guides/README.md' ? 'home' : basename(doc, '.md'));
/** The page's address keeps only ASCII, so a heading is known by a hash of its text. */
const hash = (text) => [...text].reduce((h, c) => Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0, 2166136261).toString(36);
const headingId = (doc, anchor) => `${idOf(doc)}-${hash(anchor)}`;

function href(doc, link) {
  if (/^https?:/.test(link)) return link;
  const [path, anchor] = link.split('#');
  const target = path ? join(dirname(doc), path) : doc;
  if (!docs.includes(target)) return REPOSITORY + target;
  return `#${anchor ? headingId(target, decodeURIComponent(anchor)) : idOf(target)}`;
}

/** A paragraph of nothing but links to samples becomes the running sample and its code. */
function sample(doc, token) {
  const links = token.tokens?.filter((t) => t.type !== 'text' || t.raw.trim());
  if (token.type !== 'paragraph' || !links.length) return undefined;
  const files = links.map((t) => ({ title: t.text, path: t.type === 'link' && join(dirname(doc), t.href) }));
  if (!files.every(({ path }) => path && path.startsWith(SAMPLES))) return undefined;
  const { pattern } = readScreenMeta(read(files[0].path), files[0].path);
  return { start: pattern, files };
}

function render(doc) {
  const marked = new Marked({
    renderer: {
      heading({ tokens, text, depth }) {
        const id = headingId(doc, slug(text));
        return `<h${depth} id="${id}">${this.parser.parseInline(tokens)}${depth > 1 ? `<a href="#${id}" aria-label="この見出しへのリンク">#</a>` : ''}</h${depth}>\n`;
      },
      link({ href: link, tokens }) { return `<a href="${escape(href(doc, link))}">${this.parser.parseInline(tokens)}</a>`; },
      code({ text, lang }) { return highlight(text, lang); },
      table(token) { return `<div class="scroll">${tableHtml(this.parser, token)}</div>`; },
      html({ text }) { return /^\s*<!--/.test(text) ? '' : text; },
    },
  });
  const [title, ...sections] = splitSections(marked.lexer(read(doc)));
  const heading = title.find((t) => t.type === 'heading').text;
  const parse = (tokens) => marked.parser(Object.assign(tokens.filter((t) => !sample(doc, t)), { links: {} }));
  // A sample stays beside the sections after it, up to the next sample.
  const groups = [];
  for (const tokens of [title, ...sections]) {
    const demo = tokens.map((t) => sample(doc, t)).find(Boolean);
    const last = groups.at(-1);
    if (!demo && last?.demo && idOf(doc) !== 'home') last.rest += parse(tokens);
    else groups.push({ demo, first: parse(tokens), rest: '' });
  }
  const html = groups.map(({ demo, first, rest }) => {
    if (!demo) return `<section>${first}</section>`;
    const code = demo.files.map(({ title, path }) => `<details><summary>${escape(title)} <code>${path.slice(SAMPLES.length)}</code></summary>${highlight(read(path), path.split('.').at(-1))}</details>`).join('');
    return `<section class="with-demo"><div>${first}</div><aside><div class="demo" data-start="${escape(demo.start)}"></div>${code}</aside><div>${rest}</div></section>`;
  }).join('\n');
  return { id: idOf(doc), title: heading, html, sections: sections.map(([h]) => ({ id: headingId(doc, slug(h.text)), title: h.text })) };
}

const splitSections = (tokens) => tokens.reduce((all, token) => {
  if (token.type === 'heading' && token.depth === 2) all.push([]);
  all.at(-1).push(token);
  return all;
}, [[]]);

function tableHtml(parser, { header, rows }) {
  const cells = (row, tag) => `<tr>${row.map((cell) => `<${tag}>${parser.parseInline(cell.tokens)}</${tag}>`).join('')}</tr>`;
  return `<table><thead>${cells(header, 'th')}</thead><tbody>${rows.map((row) => cells(row, 'td')).join('')}</tbody></table>`;
}

const plain = (markdown) => markdown.replace(/[`*]/g, '');
const pages = new Map(docs.map((doc) => [doc, render(doc)]));
const menu = SITE.map(({ title, docs }) => `<h2>${title}</h2><ul>${docs.map((doc) => {
  const { id, title, sections } = pages.get(doc);
  const name = id === 'home' ? 'トップ' : plain(title);
  return `<li><a href="#${id}">${escape(name)}</a><ul>${id === 'home' ? '' : sections.map((s) => `<li><a href="#${s.id}">${escape(plain(s.title))}</a></li>`).join('')}</ul></li>`;
}).join('')}</ul>`).join('');
const articles = [...pages.values()].map(({ id, title, html }) => `<article id="${id}" data-title="${escape(plain(title))}" hidden>${html}</article>`).join('\n');

// ---- Code ----

/** Builds to memory and returns the files by name. */
async function bundle(config) {
  const { output } = await build({
    logLevel: 'warn',
    ...config,
    plugins: [{
      name: 'one-file',
      enforce: 'post',
      config: () => ({ build: { write: false, cssCodeSplit: false, assetsInlineLimit: Infinity, rolldownOptions: { output: { codeSplitting: false } } } }),
    }],
  });
  return Object.fromEntries(output.map((file) => [file.fileName, file.code ?? file.source]));
}
const only = (files, end) => Object.entries(files).filter(([name]) => name.endsWith(end)).map(([, text]) => text).join('\n');
const inlineScript = (code) => `<script type="module">${code.replace(/<(?=\/script|!--)/g, '\\x3C')}</script>`;
const resolve = { dedupe: ['react', 'react-dom'] };

const samples = await bundle({ root: join(here, 'samples'), resolve });
const site = await bundle({ root: here, configFile: false, build: { rolldownOptions: { input: join(here, 'src/site.ts') } } });

mkdirSync(join(here, 'dist'), { recursive: true });
const write = (name, text) => writeFileSync(join(here, 'dist', name), text);
write('samples.html', samples['index.html']
  .replace(/\s*<link rel="stylesheet"[^>]*>/g, '')
  .replace(/\s*<script type="module"[^>]*><\/script>/g, '')
  .replace('</head>', () => `<style>${only(samples, '.css')}</style>\n</head>`)
  .replace('</body>', () => `${inlineScript(only(samples, '.js'))}\n</body>`));
write('index.html', fill(readFileSync(join(here, 'src/index.html'), 'utf8'), {
  menu,
  articles,
  style: `<style>${only(site, '.css')}</style>`,
  manifest: `<script type="application/json" id="manifest">${samples['mnwui.json'].replace(/</g, '\\u003c')}</script>`,
  script: inlineScript(only(site, '.js')),
}));
