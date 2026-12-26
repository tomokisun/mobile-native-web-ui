import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, posix, relative } from 'node:path';
import { convertEntry } from './entry.ts';
import { appPage } from './html.ts';
import { layoutProviders } from './layout.ts';
import { checkId, copyStarter, defaultNames, replace, type AppNames } from './native.ts';
import { takesProps } from './next.ts';
import { allowsMinor, dependenciesOf, entryOf, majorOf, outsideWorkspace, rangeOf, readPackage, sourceFiles, workspaceOf } from './project.ts';
import { readViteConfig, type WebConfig } from './vite-config.ts';

/** Packages that must be there once, whichever side imports them. */
const SHARED = ['react', 'react-dom', 'react-router', 'react-router-dom', '@tanstack/react-router', '@tanstack/react-query', 'wouter', 'jotai', 'zustand', 'react-redux'];
/** What Vite needs to read the styles of the web app. */
const STYLES = ['sass', 'sass-embedded', 'less', 'stylus'];
const SVGR = 'vite-plugin-svgr';
/** `routerAdapter()` replaces what reads the URL in these. */
const ROUTERS = ['react-router', 'react-router-dom', '@tanstack/react-router'];
/** From `mobile/web/src` to the web app. */
const UP = '../../..';

export interface Added { dir: string; notes: string[] }

/** Puts an app next to the code of an existing React app, in `mobile/`. Nothing outside it changes. */
export function addMobile(root: string, version: string, options: Partial<AppNames> = {}): Added {
  const json = readPackage(root);
  const dependencies = dependenciesOf(json);
  for (const name of [...SHARED, 'tailwindcss']) if (dependencies[name]) dependencies[name] = outsideWorkspace(name, dependencies[name], root);
  for (const name of STYLES) {
    const range = rangeOf(name, root);
    // Vite needs the API that Sass got in 1.70.
    if (range) dependencies[name] = name === 'sass' && !allowsMinor(range, 1, 70) ? '^1.70.0' : outsideWorkspace(name, range, root);
  }
  const web = readViteConfig(root);
  if (web.hasSvgr) {
    // Older ones refuse Vite 8.
    const range = outsideWorkspace(SVGR, rangeOf(SVGR, root) ?? '^4.5.0', root);
    dependencies[SVGR] = (majorOf(range) ?? 4) < 5 ? '^4.5.0' : range;
    web.hasNamedSvgr = (majorOf(range) ?? 4) < 4;
  }
  if (!dependencies.react) throw new Error('package.json に react がありません。Reactアプリのフォルダで実行してください');
  if ((majorOf(dependencies.react) ?? 18) < 18) throw new Error(`React ${dependencies.react} では動きません。先に18.3以降へ上げてください`);
  const dir = join(root, 'mobile');
  if (existsSync(dir)) throw new Error('mobile フォルダがすでにあります');

  // 18.3 is 18.2 with more warnings. The web app keeps the version it has.
  if (!allowsMinor(dependencies.react, 18, 3)) {
    for (const name of ['react', 'react-dom']) dependencies[name] = '^18.3.1';
  }

  const names = { ...defaultNames(basename(json.name ?? basename(root))), ...options };
  checkId(names.id);
  // React Router's DOM package brings this one along, and the adapter has to get the same copy.
  if (dependencies['react-router-dom']) dependencies['react-router'] ??= dependencies['react-router-dom'];
  const app = dependencies.next ? nextScreens(root) : reactScreens(root, dependencies);
  const write = (file: string, text: string) => {
    const path = join(dir, 'web', file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  };
  try {
    const page = appPage(root, web.publicDir);
    app.files['src/main.tsx'] = page.styles.map((file) => `import '${posix.join(UP, file)}';\n`).join('') + app.files['src/main.tsx'];
    for (const [file, text] of Object.entries(app.files)) write(file, text);
    write('package.json', packageJson(names, version, dependencies));
    write('vite.config.ts', viteConfig(root, names, dependencies, web));
    write('tsconfig.json', tsconfig(root));
    write('index.html', page.html);
    app.notes.push(...page.notes, ...leftBehind(root, dependencies, web));
    write('.gitignore', 'node_modules/\ndist/\n');
    for (const part of ['ios', 'android'] as const) copyStarter(part, dir, names, withoutExamples);
  } catch (error) {
    // Half an app would only stand in the way of the next try.
    rmSync(dir, { recursive: true, force: true });
    throw error;
  }
  if (dependencies['@tanstack/react-query'] && !Object.values(app.files).some((text) => text.includes('shareQueries('))) {
    app.notes.push('TanStack Queryのキャッシュを画面の間でそろえるには、mobile/web/src/main.tsx で、`@mnwui/adapters/queries` の `shareQueries` にアプリの QueryClient を渡してください');
  }
  return { dir, notes: app.notes };
}

/** The starter shows a native screen and a test of its items, which this app does not have. */
function withoutExamples(file: string, text: string): string | undefined {
  if (/AboutView|UITests/.test(file)) return undefined;
  if (file.endsWith('App.swift')) {
    return replace(replace(text, /.*nativeScreens\["about"\].*\n/, ''), 'import SwiftUI\n', '');
  }
  if (file.endsWith('MainActivity.kt')) {
    return replace(replace(text, /.*nativeScreens = mapOf\("about".*\n/, ''), 'import android.widget.TextView\n', '');
  }
  if (file.endsWith('project.yml')) {
    const app = replace(text, /  StarterUITests:\n    type:[\s\S]*?(?=^schemes:)/m, '');
    return replace(replace(app, /.*StarterUITests: \[test\]\n/, ''), /    test:\n      targets: \[StarterUITests\]\n/, '');
  }
  return text;
}

type Screens = { files: Record<string, string>; notes: string[] };

function reactScreens(root: string, dependencies: Record<string, string>): Screens {
  const notes: string[] = [];
  const entry = entryOf(root);
  const converted = entry && convertEntry(readFileSync(join(root, entry), 'utf8'), entry, (source) => posix.join(UP, posix.dirname(entry), source));
  const extension = entry?.endsWith('.js') ? 'jsx' : entry?.split('.').at(-1) ?? 'tsx';
  const files: Record<string, string> = { 'src/main.tsx': MAIN };
  if (converted) {
    files[`src/app.${extension}`] = converted.code;
    notes.push(...converted.notes);
  } else {
    const component = sourceFiles(root).find((file) => /(^|\/)App\.[jt]sx?$/.test(file));
    files['src/app.tsx'] = component
      ? `export { default as MobileApp } from '${UP}/${component.replace(/\.[jt]sx?$/, '')}';\n`
      : 'export function MobileApp() {\n  return <p>ここに画面の中身を書きます</p>;\n}\n';
    notes.push(`${entry ?? '起動用のファイル'}から画面を読み取れませんでした。mobile/web/src/app.tsx に、ルーターを含むアプリ全体の部品を書いてください`);
  }
  // Without a router around it, react-admin makes one of its own that reads the URL.
  if (converted && (dependencies['react-admin'] || dependencies['ra-core']) && !/Router/.test(converted.code)) {
    files[`src/app.${extension}`] = `import { ScreenRouterProvider } from '@mnwui/adapters/react-router';\n${converted.code
      .replace('export function MobileApp()', 'function Admin()')}\nconst routes = [{ path: '*', element: <Admin /> }];\n\nexport function MobileApp() {\n  return <ScreenRouterProvider routes={routes} />;\n}\n`;
  }
  if (![...ROUTERS, 'wouter'].some((name) => dependencies[name])) {
    files['src/screens/home.tsx'] = screen('/', 'tab-root', 'ホーム');
    return { files, notes };
  }
  if (dependencies.wouter) notes.push('wouterのルートを `@mnwui/adapters/wouter` の `ScreenRouter` で囲んでください');
  files['src/screens/home.tsx'] = screen('/', 'tab-root', 'ホーム');
  files['src/screens/page.tsx'] = screen('/*', 'push', '');
  notes.push('どの画面も最初は1つの定義 `mobile/web/src/screens/page.tsx` で開きます。タイトルや、下から出る画面は、`route` ごとにファイルを足して決めます');
  notes.push('Webのヘッダーは、ネイティブのヘッダーと重なります。アプリではどちらかを消してください。ネイティブの方は、画面の `options` に `headerShown: false` と書くと消えます');
  return { files, notes };
}

/** A tab bar with a single tab only takes room. Without `tabBarHidden` it comes back. */
const screen = (route: string, presentation: string, title: string) => `import { defineScreen } from '@mnwui/react';
import { MobileApp } from '../app';

export default defineScreen({
  route: '${route}',
  presentation: '${presentation}',
  options: { title: '${title}', tabBarHidden: true },
  component: MobileApp,
});
`;

/** What the web app has and `mobile/` does not, where that may matter. */
function leftBehind(root: string, dependencies: Record<string, string>, web: WebConfig): string[] {
  const notes: string[] = [];
  const read = (pattern: RegExp) => readdirSync(root).filter((file) => pattern.test(file)).map((file) => ({ file, text: readFileSync(join(root, file), 'utf8') }));
  for (const { file, text } of read(/^vite\.config\.[cm]?[jt]s$/)) {
    const known = /^(@vitejs\/|@tailwindcss\/vite$|vite$|vitest|vite-tsconfig-paths$|vite-plugin-svgr$|vite-plugin-pwa$|vite-plugin-checker$|vite-plugin-sitemap$|vite-plugin-eslint$|rollup-plugin-visualizer$|@vitest\/|(node:)?(path|url|fs|process)$)/;
    const plugins = [...text.matchAll(/^import .*?from\s*['"]([^'"]+)['"]/gm)].map(([, source]) => source).filter((source) => !known.test(source));
    const defines = web.defines.filter((name) => !name.startsWith('process.env'));
    const parts = [...(plugins.length > 0 ? [`プラグイン(${plugins.join('、')})`] : []), ...(defines.length > 0 ? [`\`define\`(${defines.join('、')})`] : [])];
    if (parts.length > 0) notes.push(`${file} の${parts.join('と')}は写していません。画面の表示に要るものだけを mobile/web/vite.config.ts に足してください`);
  }
  if (read(/^tsconfig\.json$/).some(({ text }) => /"include"\s*:\s*\[[^\]]*"(\.\/)?\*\*\//.test(text))) notes.push('元の tsconfig.json の `exclude` に "mobile" を足してください。今は、元のアプリの型チェックに mobile も入ります');
  if (dependencies.next && [...read(/^(middleware|proxy)\.[jt]s$/), ...(existsSync(join(root, 'src')) ? readdirSync(join(root, 'src')).filter((file) => /^(middleware|proxy)\.[jt]s$/.test(file)) : [])].length > 0) {
    notes.push('Next.jsのミドルウェアは、アプリの中では動きません。リダイレクトやロケールの付いたURLへの書き換えに頼る所は、リンクの行き先に最初から正しいURLを書いてください');
  }
  return notes;
}

/** One screen for each client page. Pages that render on the server cannot come along. */
function nextScreens(root: string): Screens {
  const files: Record<string, string> = { 'src/main.tsx': MAIN };
  const onServer: string[] = [];
  const withoutProps: string[] = [];
  const pages: string[] = [];
  for (const file of sourceFiles(root)) {
    const match = /^(?:src\/)?(app|pages)\/(.*)\.[jt]sx?$/.exec(file);
    if (!match || /^(_|api\/)/.test(match[2]) || (match[1] === 'app' && !/(^|\/)page$/.test(match[2]))) continue;
    const segments = match[2].split('/').filter((s, i, all) => !/^\(.*\)$/.test(s) && !s.startsWith('@') && !(i === all.length - 1 && /^(page|index)$/.test(s)));
    const code = readFileSync(join(root, file), 'utf8');
    const isServer = match[1] === 'app' ? !/^\s*(\/\/.*\n|\/\*[\s\S]*?\*\/|\s)*['"]use client['"]/.test(code) : /getInitialProps/.test(code) || (/getServerSideProps|getStaticProps/.test(code) && takesProps(code, file));
    if (!isServer && /getServerSideProps|getStaticProps/.test(code)) withoutProps.push(file);
    if (isServer) { onServer.push(file); continue; }
    pages.push(file);
    const route = `/${segments.map((s) => (/^\[+\.\.\./.test(s) ? '*' : s.replace(/^\[(.+)\]$/, ':$1'))).join('/')}`;
    const name = segments.map((s) => s.replace(/[^\w-]/g, '')).join('-') || 'home';
    files[`src/screens/${name}.tsx`] = `import { nextPage } from '@mnwui/adapters/next/page';
import { defineScreen } from '@mnwui/react';
import Page from '${UP}/../${file.replace(/\.[jt]sx?$/, '')}';

export default defineScreen({
  route: '${route}',
  presentation: '${route === '/' ? 'tab-root' : 'push'}',
  options: { title: '${route === '/' ? 'ホーム' : ''}', tabBarHidden: true },
  component: nextPage(Page),
});
`;
  }
  const notes = [];
  if (!files['src/screens/home.tsx']) {
    files['src/screens/home.tsx'] = `import { defineScreen } from '@mnwui/react';

export default defineScreen({
  route: '/',
  presentation: 'tab-root',
  options: { title: 'ホーム', tabBarHidden: true },
  component: () => <p>最初の画面をここに書きます</p>,
});
`;
    notes.push('最初のページはサーバーで描画しているため、mobile/web/src/screens/home.tsx に最初の画面を書いてください');
  }
  notes.unshift(`クライアントで描画するページ${pages.length}個を画面にしました`);
  if (onServer.length > 0) notes.push(`サーバーで描画する次のページは画面にしていません。データをAPIから取る画面として書きます\n${onServer.map((f) => `    ${f}`).join('\n')}`);
  if (withoutProps.length > 0) notes.push(`次のページの \`getServerSideProps\` などは動きません。ログインの確認や翻訳の読み込みをしていたら、アプリの側に書いてください\n${withoutProps.map((f) => `    ${f}`).join('\n')}`);
  const fromFile = (file: string) => (source: string) => posix.join(UP, posix.dirname(file), source);
  const layouts = sourceFiles(root).filter((f) => /^(src\/)?(app\/(.*\/)?layout|pages\/_app)\.[jt]sx?$/.test(f))
    .sort((x, y) => x.split('/').length - y.split('/').length);
  // A package or an alias like `@/styles/globals.css` resolves from here too.
  const css = layouts.flatMap((f) => [...readFileSync(join(root, f), 'utf8').matchAll(/^import ['"]([^'"]+\.(?:css|scss|sass|less|styl))['"]/gm)]
    .map(([, source]) => (source.startsWith('.') ? fromFile(f)(source) : source)));
  // The same wrapper goes around every screen, so only layouts that all the pages share can be in it.
  const isShared = (f: string) => /\/_app\.|^_app\./.test(f) || pages.every((page) => !/^(src\/)?app\//.test(page) || page.startsWith(`${posix.dirname(f)}/`));
  const wrappers: string[] = [];
  const left: string[] = [];
  for (const file of layouts) {
    const { code, skipped } = layoutProviders(readFileSync(join(root, file), 'utf8'), file, fromFile(file));
    if (skipped.length > 0) notes.push(`${file} の ${skipped.join('、')} は、layoutの中の値を受け取るので引き継いでいません。必要なら mobile/web/src/main.tsx の \`wrapper\` に渡してください`);
    if (!code) continue;
    if (!isShared(file)) { left.push(file); continue; }
    const name = `providers${wrappers.length > 0 ? wrappers.length + 1 : ''}`;
    files[`src/${name}.tsx`] = code;
    wrappers.push(name);
  }
  if (left.length > 0) notes.push(`一部のページだけに付くProviderは引き継いでいません。必要な画面の部品を囲んでください\n${left.map((f) => `    ${f}`).join('\n')}`);
  let main = MAIN;
  if (wrappers.length > 0) {
    const local = (i: number) => (wrappers.length === 1 ? 'LayoutProviders' : `Layout${i + 1}`);
    const imports = wrappers.map((name, i) => `import { LayoutProviders${wrappers.length === 1 ? '' : ` as ${local(i)}`} } from './${name}';\n`).join('');
    const nested = wrappers.reduceRight((inner, _, i) => `<${local(i)}>${inner}</${local(i)}>`, '{children}');
    const wrapper = wrappers.length === 1 ? 'LayoutProviders' : `({ children }) => ${nested}`;
    main = main.replace("from 'virtual:mnwui/screens';\n", `from 'virtual:mnwui/screens';\n${imports}`).replace('bundleVersion });', `bundleVersion, wrapper: ${wrapper} });`);
  }
  files['src/main.tsx'] = css.map((file) => `import '${file}';\n`).join('') + main;
  return { files, notes };
}

const MAIN = `import { startApp } from '@mnwui/react';
import { bundleVersion, screens } from 'virtual:mnwui/screens';

void startApp({ screens, bundleVersion });
`;

/** Path aliases like `@/` come from the config of the web app. */
const tsconfig = (root: string) => `${JSON.stringify({
  extends: ['tsconfig.app.json', 'tsconfig.json', 'jsconfig.json'].filter((file) => existsSync(join(root, file))).slice(0, 1).map((file) => `../../${file}`),
  compilerOptions: {
    target: 'ES2022', lib: ['ES2023', 'DOM', 'DOM.Iterable'], module: 'ESNext', moduleResolution: 'Bundler', jsx: 'react-jsx',
    strict: true, noEmit: true, skipLibCheck: true, isolatedModules: true, allowJs: true, types: ['vite/client', '@mnwui/vite/client'],
  },
  include: ['src'],
}, null, 2)}\n`;

function packageJson(names: AppNames, version: string, dependencies: Record<string, string>): string {
  const react = dependencies.react;
  const major = majorOf(react) ?? 19;
  return `${JSON.stringify({
    name: `${names.id.split('.').at(-1)}-mobile`,
    private: true,
    version: '1.0.0',
    type: 'module',
    scripts: { dev: 'vite --host', build: 'vite build', check: 'mnwui check ../..' },
    dependencies: {
      '@mnwui/adapters': `^${version}`, '@mnwui/react': `^${version}`,
      ...Object.fromEntries(SHARED.filter((name) => dependencies[name]).map((name) => [name, dependencies[name]])),
      react, 'react-dom': dependencies['react-dom'] ?? react,
    },
    devDependencies: {
      '@mnwui/cli': `^${version}`, '@mnwui/vite': `^${version}`,
      ...(dependencies.tailwindcss && (majorOf(dependencies.tailwindcss) ?? 0) >= 4 && { '@tailwindcss/vite': dependencies.tailwindcss, tailwindcss: dependencies.tailwindcss }),
      ...(majorOf(dependencies.tailwindcss) === 3 && { tailwindcss: dependencies.tailwindcss }),
      ...Object.fromEntries([...STYLES, SVGR].filter((name) => dependencies[name]).map((name) => [name, dependencies[name]])),
      '@types/react': `^${major}.0.0`, '@types/react-dom': `^${major}.0.0`, '@vitejs/plugin-react': '^6.3.1', typescript: '^7.1.2', vite: '^8.4.4',
    },
  }, null, 2)}\n`;
}

function viteConfig(root: string, names: AppNames, dependencies: Record<string, string>, web: WebConfig): string {
  const isNext = dependencies.next !== undefined;
  const isCra = dependencies['react-scripts'] !== undefined;
  // As a plain object, so that a variable without a value is undefined, as in the web app.
  const envPrefix = isCra ? 'REACT_APP_' : web.defines.some((name) => name.startsWith('process.env')) ? 'VITE_' : undefined;
  const hasRouter = ROUTERS.some((name) => dependencies[name]);
  const tailwind = majorOf(dependencies.tailwindcss) ?? 0;
  const tailwindConfig = readdirSync(root).find((file) => /^tailwind\.config\.[cm]?[jt]s$/.test(file));
  const isOldTailwind = tailwind === 3 && tailwindConfig !== undefined;
  const hasJsx = sourceFiles(root).some((file) => file.endsWith('.js') && /<[A-Za-z>]/.test(readFileSync(join(root, file), 'utf8')));
  const imports = [
    (tailwind >= 4 || isOldTailwind || envPrefix) && "import { resolve } from 'node:path';",
    isNext && "import { nextAdapter } from '@mnwui/adapters/next';",
    hasRouter && "import { routerAdapter } from '@mnwui/adapters/routers';",
    "import { mnwui } from '@mnwui/vite';",
    tailwind >= 4 && "import tailwindcss from '@tailwindcss/vite';",
    "import react from '@vitejs/plugin-react';",
    web.hasSvgr && `import svgr from '${SVGR}';`,
    `import { ${web.conditions.length > 0 ? 'defaultClientConditions, ' : ''}defineConfig${envPrefix ? ', loadEnv' : ''}${tailwind >= 4 ? ', type Plugin' : ''} } from 'vite';`,
    isOldTailwind && "import tailwindcss from 'tailwindcss';",
  ].filter(Boolean).join('\n');
  const setup = [
    tailwind >= 4 && `
/** Tailwind looks for class names under the Vite root. The components are in the web app. */
const tailwindSource: Plugin = {
  name: 'tailwind-source',
  enforce: 'pre',
  transform: (code, id) => (id.endsWith('.css') && /@import\\s+['"]tailwindcss/.test(code) ? \`\${code}\\n@source "\${resolve(import.meta.dirname, '../..')}";\` : undefined),
};`,
    isOldTailwind && `
// The paths in its config start at the web app.
process.chdir(resolve(import.meta.dirname, '../..'));`,
  ].filter(Boolean).join('\n');
  const plugins = ['react()', web.hasSvgr && (web.hasNamedSvgr ? "svgr({ include: '**/*.svg', svgrOptions: { exportType: 'named' } })" : 'svgr()'), tailwind >= 4 && 'tailwindSource, tailwindcss()', isNext && 'nextAdapter()', hasRouter && 'routerAdapter()'].filter(Boolean).join(', ');
  const shared = ['@mnwui/react', '@mnwui/adapters', ...SHARED.filter((name) => dependencies[name])];
  const config = `{${isOldTailwind ? '\n  root: import.meta.dirname,' : ''}
  plugins: [${plugins}, mnwui({
    bundleVersion: '1.0.0',
    tabs: [{ id: 'home', title: 'ホーム', url: '/', systemIcon: 'house' }],${hasJsx ? '\n    jsxInJs: true,' : ''}
  })],
  // The code, the public files and the .env files of the web app.
  publicDir: '${posix.join('../..', web.publicDir)}',
  envDir: '${posix.join('../..', web.envDir)}',
  resolve: {
    tsconfigPaths: true,${web.conditions.length > 0 ? `
    conditions: [${web.conditions.map((name) => `'${name}'`).join(', ')}, ...defaultClientConditions],` : ''}
    // The web app has its own copy of these. There must be one of each.
    dedupe: ${JSON.stringify(shared).replaceAll('"', "'").replaceAll(',', ', ')},
  },
  server: { fs: { allow: ['${relative(join(root, 'mobile/web'), workspaceOf(root)).replaceAll('\\', '/')}'] } },${isOldTailwind ? `
  css: { postcss: { plugins: [tailwindcss({ config: './${tailwindConfig}' })] } },` : ''}${envPrefix ? `
  define: { 'process.env': loadEnv(mode, resolve(import.meta.dirname, '${posix.join('../..', web.envDir)}'), '${envPrefix}') },` : ''}
}`;
  return `${imports}\n${setup ? `${setup}\n` : ''}\nexport default defineConfig(${envPrefix ? `({ mode }) => (${config})` : config});\n`;
}
