// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { convertEntry } from '../src/entry.ts';
import { layoutProviders } from '../src/layout.ts';
import { addMobile, checkProject, newApp } from '../src/index.ts';

let root: string;
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'mnwui-cli-')); });
afterEach(() => rmSync(root, { recursive: true }));

const write = (files: Record<string, string>) => {
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
  }
};
const read = (file: string) => readFileSync(join(root, file), 'utf8');
const convert = (code: string, file = 'main.tsx') => convertEntry(code, file, (source) => source.replace('./', '../web/'));

describe('convertEntry', () => {
  it('keeps the tree, also the router', () => {
    expect(convert(`import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link } from 'react-router-dom';
import App from './App';
const client = make();
createRoot(document.getElementById('root')!).render(<Provider client={client}><BrowserRouter><App /></BrowserRouter></Provider>);
`)).toEqual({
      notes: [],
      code: `import { BrowserRouter, Link } from 'react-router-dom';
import App from '../web/App';
const client = make();
export function MobileApp() {
  return (
    <Provider client={client}><BrowserRouter><App /></BrowserRouter></Provider>
  );
}
`,
    });
  });

  it('shares the query client', () => {
    const code = convert("import { QueryClient, QueryClientProvider } from '@tanstack/react-query';\nconst client = new QueryClient({ defaultOptions: {} });\nroot.render(<QueryClientProvider client={client} />);")!.code;
    expect(code).toContain("import { shareQueries } from '@mnwui/adapters/queries';");
    expect(code).toContain('const client = shareQueries(new QueryClient({ defaultOptions: {} }));');
  });

  it('drops the container and says what ran before the first draw', () => {
    const { code, notes } = convert("const root = document.getElementById('root');\nif (!root) throw new Error('none');\nenableMocking().then(() => { createRoot(root).render(<App />); });")!;
    expect(code).toBe('export function MobileApp() {\n  return (\n    <App />\n  );\n}\n');
    expect(notes[0]).toContain('`enableMocking()`');
  });

  it('gives up on a file that draws nothing', () => {
    expect(convert('export const a = 1;')).toBeUndefined();
  });
});

describe('layoutProviders', () => {
  const layout = (body: string) => layoutProviders(`import { Suspense } from 'react';
import Script from 'next/script';
import { ThemeProvider } from 'next-themes';
import Providers, { Session as S } from './providers';
import { Header } from '@/header';
export default async function Layout({ children }) { const session = await auth(); return ${body}; }`, 'app/layout.tsx', (source) => `../web/${source.slice(2)}`);

  it('takes what is around the page, and nothing beside it', () => {
    expect(layout('<html><body><Header /><ThemeProvider attribute="class" themes={["a"]} enableSystem><Providers><main>{children}</main></Providers></ThemeProvider></body></html>')).toEqual({
      skipped: [],
      code: `import type { ReactNode } from 'react';
import { ThemeProvider } from 'next-themes';
import Providers from '../web/providers';

export function LayoutProviders({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider attribute="class" themes={["a"]} enableSystem><Providers>{children}</Providers></ThemeProvider>
  );
}
`,
    });
  });

  it('leaves out what needs a value of the layout', () => {
    expect(layout('<S session={session}>{children}</S>')).toEqual({ skipped: ['S'] });
    expect(layout('<html><body>{children}</body></html>')).toEqual({ skipped: [] });
  });

  it('reads _app', () => {
    expect(layoutProviders("import { Store } from '../store';\nexport default ({ Component, pageProps }) => <Store><Component {...pageProps} /></Store>;", 'pages/_app.js', (s) => s).code).toContain('<Store>{children}</Store>');
  });
});

describe('newApp', () => {
  it('uses the names of the app everywhere, once', () => {
    newApp(join(root, 'shop'), { title: "A & 'B'", id: 'com.starter.shop' });
    expect(read('shop/ios/project.yml')).toMatch(/bundleIdPrefix: com\.starter\n[\s\S]*PRODUCT_BUNDLE_IDENTIFIER: com\.starter\.shop\n[\s\S]*CFBundleDisplayName: "A & 'B'"/);
    expect(read('shop/android/app/src/main/AndroidManifest.xml')).toContain(`android:label="A &#38; \\'B\\'"`);
    expect(read('shop/android/app/src/main/kotlin/com/starter/shop/MainActivity.kt')).toContain('package com.starter.shop\n');
    expect(read('shop/.gitignore')).not.toContain('package-lock.json');
    expect(statSync(join(root, 'shop/android/gradlew')).mode & 0o111).not.toBe(0);
  });

  it('does not hide a type of the shell behind the module of the app', () => {
    newApp(join(root, 'a'), { id: 'com.acme.shell' });
    expect(read('a/ios/project.yml')).toContain('name: ShellApp\n');
  });

  it('refuses IDs that do not build and folders in use', () => {
    expect(() => newApp(join(root, 'a'), { id: 'Shop' })).toThrow('使えません');
    expect(() => newApp(join(root, 'a'), { id: 'com.new.shop' })).toThrow('予約語');
    write({ 'b/file': '' });
    expect(() => newApp(join(root, 'b'))).toThrow('空のフォルダ');
  });
});

describe('addMobile', () => {
  const web = {
    'package.json': JSON.stringify({ name: '@acme/web-shop', dependencies: { react: '^19.0.0', 'react-dom': '^19.0.0' } }),
    'src/main.jsx': "import App from './App';\nroot.render(<App />);",
    'src/App.jsx': 'export default () => <p>{location.pathname}</p>;',
  };

  it('puts the app next to the web code and leaves that alone', () => {
    write(web);
    addMobile(root, '1.2.3');
    expect(read('src/main.jsx')).toBe(web['src/main.jsx']);
    expect(read('mobile/web/src/app.jsx')).toContain("import App from '../../../src/App';");
    expect(JSON.parse(read('mobile/web/package.json'))).toMatchObject({ name: 'webshop-mobile', dependencies: { '@mnwui/react': '^1.2.3', react: '^19.0.0' } });
    expect(read('mobile/android/app/build.gradle.kts')).toContain('applicationId = "com.example.webshop"');
    for (const file of ['ios/project.yml', 'ios/Webshop/App.swift', 'android/app/src/main/kotlin/com/example/webshop/MainActivity.kt']) {
      expect(read(`mobile/${file}`)).not.toMatch(/about|UITests/i);
    }
    expect(checkProject(root).findings.map((f) => `${f.file}:${f.rule}`)).toEqual(['src/App.jsx:url']);
  });

  it('brings along what the page sets up, and leaves the rest', () => {
    write({ ...web, 'public/config.js': '', 'index.html': `<!doctype html><html lang="en" class="dark"><head>
<!-- <link rel="stylesheet" href="/old.css"> --><link rel="icon" href="/a.svg"><meta name="description" content="x"><title>Shop</title>
<link rel="stylesheet" href="https://fonts.example/inter.css"><script src="./config.js"></script><script src="/gone.js"></script><style>body { margin: 0 }</style></head>
<body class="font-sans"><noscript>No</noscript><div class="h-full" id="app"><p>Loading</p></div><script>window.global = window;</script><script type="module" src="/src/main.jsx"></script></body></html>` });
    const { notes } = addMobile(root, '1.2.3');
    expect(read('mobile/web/index.html')).toBe(`<!doctype html>
<html lang="en" class="dark">
  <head>
    <meta charset="utf-8" />
    <link rel="stylesheet" href="https://fonts.example/inter.css">
    <script src="/config.js"></script>
    <style>body { margin: 0 }</style>
  </head>
  <body class="font-sans">
    <div class="h-full" id="root"></div>
    <script>window.global = window;</script>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`);
    expect(notes.join('\n')).toMatch(/gone\.js[\s\S]*"app"/);
  });

  it('takes React 18.3 for an app that is held at 18.2', () => {
    const version = (react: string) => {
      rmSync(join(root, 'mobile'), { recursive: true, force: true });
      write({ ...web, 'package.json': JSON.stringify({ name: 'shop', dependencies: { react } }) });
      addMobile(root, '1.2.3');
      return JSON.parse(read('mobile/web/package.json')).dependencies.react;
    };
    expect(['18.2.0', '~18.2.0', '^18.2.0', '18.3.1', '>=18'].map(version)).toEqual(['^18.3.1', '^18.3.1', '^18.2.0', '18.3.1', '>=18']);
  });

  it('reads the layouts below app/', () => {
    write({
      'package.json': '{"name":"n","dependencies":{"next":"^16.0.0","react":"^19.0.0"}}',
      'middleware.ts': '',
      'app/[locale]/layout.tsx': "import './globals.css';\nimport '@/other.css';\nimport { Theme } from './theme';\nexport default ({ children }) => <Theme>{children}</Theme>;",
      'app/[locale]/shop/layout.tsx': "import { Cart } from './cart';\nexport default ({ children }) => <Cart>{children}</Cart>;",
      'app/[locale]/page.tsx': "'use client';\nexport default () => null;",
      'app/[locale]/shop/page.tsx': "'use client';\nexport default () => null;",
    });
    const { notes } = addMobile(root, '1.2.3');
    expect(read('mobile/web/src/main.tsx')).toContain("import '../../../app/[locale]/globals.css';\nimport '@/other.css';");
    expect(read('mobile/web/src/providers.tsx')).toContain('<Theme>{children}</Theme>');
    expect(notes.join('\n')).toMatch(/app\/\[locale\]\/shop\/layout\.tsx/);
    expect(notes.join('\n')).toContain('ミドルウェア');
  });

  it('finds the entry in index.html and brings the style languages of a workspace', () => {
    write({
      'package.json': '{"name":"all","workspaces":["*"]}',
      'editor/package.json': '{"name":"editor","devDependencies":{"sass":"1.51.0"}}',
      'public/a.js': '',
      'editor/fonts.css': '',
      'app/vite.config.mts': "import svgr from 'vite-plugin-svgr';\nexport default defineConfig(({ mode }) => ({ envDir: '../', publicDir: '../public', resolve: { conditions: ['source'] }, define: { 'process.env': env, __SHA__: sha } }));",
      'app/package.json': '{"name":"draw","dependencies":{"react":"catalog:"}}',
      'app/node_modules/react/package.json': '{"version":"19.2.1"}',
      'app/index.html': '<head><link rel="stylesheet" href="../editor/fonts.css" /></head><body><div id="root"></div><script type="module" src="index.tsx"></script></body>',
      'app/index.tsx': "import './a.scss';\nimport { registerSW } from 'virtual:pwa-register';\nimport { App } from './App';\nconst update = registerSW();\nupdate();\ncreateRoot(el).render(<App />);",
      'app/App.tsx': 'export const App = () => document.cookie;',
      'app/other.ts': 'document.cookie;',
    });
    const { notes } = addMobile(join(root, 'app'), '1.2.3');
    expect(notes.join('\n')).toMatch(/`virtual:pwa-register`[\s\S]*`define`\(__SHA__\)/);
    expect(read('app/mobile/web/src/app.tsx')).not.toMatch(/registerSW|update/);
    expect(read('app/mobile/web/src/main.tsx')).toMatch(/^import '\.\.\/\.\.\/\.\.\/\.\.\/editor\/fonts\.css';/);
    const config = read('app/mobile/web/vite.config.ts');
    for (const line of ["publicDir: '../../../public'", "envDir: '../../..'", "conditions: ['source', ...defaultClientConditions]", "allow: ['../../..']", 'svgr()', "'process.env': loadEnv("]) expect(config).toContain(line);
    expect(read('app/mobile/web/src/app.tsx')).toContain("import { App } from '../../../App';");
    expect(JSON.parse(read('app/mobile/web/package.json'))).toMatchObject({ dependencies: { react: '^19.2.1' }, devDependencies: { sass: '^1.70.0' } });
    expect(checkProject(join(root, 'app')).findings.map((f) => f.file)).toEqual(['App.tsx']);
  });

  it('keeps pages that ask the server for nothing they draw', () => {
    const server = 'export async function getServerSideProps() { return { props: {} }; }';
    write({
      'package.json': '{"name":"n","dependencies":{"next":"^16.0.0","react":"^19.0.0"}}',
      'pages/a.tsx': `export default function A() { return null; }\n${server}`,
      'pages/b.tsx': `const B = () => null;\nexport default B;\nexport { getServerSideProps } from '../lib';`,
      'pages/c.tsx': `export default function C({ user }) { return user; }\n${server}`,
      'pages/d.tsx': `export default withUser(function D() { return null; });\n${server}`,
    });
    const { notes } = addMobile(root, '1.2.3');
    expect(['a', 'b', 'c', 'd'].map((name) => existsSync(join(root, `mobile/web/src/screens/${name}.tsx`)))).toEqual([true, true, false, false]);
    expect(notes.join('\n')).toMatch(/getServerSideProps[^\n]*\n    pages\/a\.tsx\n    pages\/b\.tsx/);
  });

  it('checks only what the app imports', () => {
    write({ ...web, 'server/index.js': 'document.cookie;', 'src/unused.js': 'document.cookie;', 'src/App.jsx': "import x from '@/lib/x';\nexport default () => x;", 'src/lib/x.ts': 'export default document.cookie;' });
    expect(checkProject(root).findings.map((f) => f.file)).toEqual(['src/lib/x.ts']);
  });

  it('leaves nothing behind when it cannot be done', () => {
    write({ ...web, 'src/main.jsx': 'root.render(<App' });
    expect(() => addMobile(root, '1.2.3')).toThrow('src/main.jsx');
    expect(existsSync(join(root, 'mobile'))).toBe(false);
    write({ 'package.json': '{"dependencies":{"react":"^16.0.0"}}' });
    expect(() => addMobile(root, '1.2.3')).toThrow('18.3');
  });
});
