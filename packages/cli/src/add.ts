import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, posix } from 'node:path';
import { convertEntry } from './entry.ts';
import { layoutProviders } from './layout.ts';
import { checkId, copyStarter, defaultNames, replace, type AppNames } from './native.ts';
import { ENTRIES, dependenciesOf, majorOf, readPackage, sourceFiles } from './project.ts';

/** Packages that must be there once, whichever side imports them. */
const SHARED = ['react', 'react-dom', 'react-router', 'react-router-dom', '@tanstack/react-router', '@tanstack/react-query', 'wouter', 'jotai', 'zustand', 'react-redux'];
/** From `mobile/web/src` to the web app. */
const UP = '../../..';

export interface Added { dir: string; notes: string[] }

/** Puts an app next to the code of an existing React app, in `mobile/`. Nothing outside it changes. */
export function addMobile(root: string, version: string, options: Partial<AppNames> = {}): Added {
  const json = readPackage(root);
  const dependencies = dependenciesOf(json);
  if (!dependencies.react) throw new Error('package.json に react がありません。Reactアプリのフォルダで実行してください');
  if ((majorOf(dependencies.react) ?? 18) < 18) throw new Error(`React ${dependencies.react} では動きません。先に18.3以降へ上げてください`);
  const dir = join(root, 'mobile');
  if (existsSync(dir)) throw new Error('mobile フォルダがすでにあります');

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
    for (const [file, text] of Object.entries(app.files)) write(file, text);
    write('package.json', packageJson(names, version, dependencies));
    write('vite.config.ts', viteConfig(root, names, dependencies));
    write('tsconfig.json', tsconfig(root));
    write('index.html', INDEX);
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
  const entry = ENTRIES.find((file) => existsSync(join(root, file)));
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
    notes.push(`${entry ?? '起動用のファイル'}から画面を読み取れませんでした。mobile/web/src/app.tsx に、ルーターより内側の部品を書いてください`);
  }
  if (!['react-router', 'react-router-dom', '@tanstack/react-router', 'wouter'].some((name) => dependencies[name])) {
    files['src/screens/home.tsx'] = screen('/', 'tab-root', 'ホーム');
    return { files, notes };
  }
  if (dependencies.wouter) notes.push('wouterのルートを `@mnwui/adapters/wouter` の `ScreenRouter` で囲んでください');
  files['src/screens/home.tsx'] = screen('/', 'tab-root', 'ホーム');
  files['src/screens/page.tsx'] = screen('/*', 'push', '');
  notes.push('どの画面も最初は1つの定義 `mobile/web/src/screens/page.tsx` で開きます。タイトルや、下から出る画面は、`route` ごとにファイルを足して決めます');
  notes.push('Webのヘッダーやタブバーは、ネイティブのバーと重なります。アプリでは出さないようにしてください');
  return { files, notes };
}

const screen = (route: string, presentation: string, title: string) => `import { defineScreen } from '@mnwui/react';
import { MobileApp } from '../app';

export default defineScreen({
  route: '${route}',
  presentation: '${presentation}',
  options: { title: '${title}' },
  component: MobileApp,
});
`;

/** One screen for each client page. Pages that render on the server cannot come along. */
function nextScreens(root: string): Screens {
  const files: Record<string, string> = { 'src/main.tsx': MAIN };
  const onServer: string[] = [];
  let count = 0;
  for (const file of sourceFiles(root)) {
    const match = /^(?:src\/)?(app|pages)\/(.*)\.[jt]sx?$/.exec(file);
    if (!match || /^(_|api\/)/.test(match[2]) || (match[1] === 'app' && !/(^|\/)page$/.test(match[2]))) continue;
    const segments = match[2].split('/').filter((s, i, all) => !/^\(.*\)$/.test(s) && !s.startsWith('@') && !(i === all.length - 1 && /^(page|index)$/.test(s)));
    const code = readFileSync(join(root, file), 'utf8');
    const isServer = match[1] === 'app' ? !/^\s*(\/\/.*\n|\/\*[\s\S]*?\*\/|\s)*['"]use client['"]/.test(code) : /getServerSideProps|getStaticProps|getInitialProps/.test(code);
    if (isServer) { onServer.push(file); continue; }
    count++;
    const route = `/${segments.map((s) => (/^\[+\.\.\./.test(s) ? '*' : s.replace(/^\[(.+)\]$/, ':$1'))).join('/')}`;
    const name = segments.map((s) => s.replace(/[^\w-]/g, '')).join('-') || 'home';
    files[`src/screens/${name}.tsx`] = `import { nextPage } from '@mnwui/adapters/next/page';
import { defineScreen } from '@mnwui/react';
import Page from '${UP}/../${file.replace(/\.[jt]sx?$/, '')}';

export default defineScreen({
  route: '${route}',
  presentation: '${route === '/' ? 'tab-root' : 'push'}',
  options: { title: '${route === '/' ? 'ホーム' : ''}' },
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
  options: { title: 'ホーム' },
  component: () => <p>最初の画面をここに書きます</p>,
});
`;
    notes.push('最初のページはサーバーで描画しているため、mobile/web/src/screens/home.tsx に最初の画面を書いてください');
  }
  notes.unshift(`クライアントで描画するページ${count}個を画面にしました`);
  if (onServer.length > 0) notes.push(`サーバーで描画する次のページは画面にしていません。データをAPIから取る画面として書きます\n${onServer.map((f) => `    ${f}`).join('\n')}`);
  const layouts = sourceFiles(root).filter((f) => /^(src\/)?(app\/layout|pages\/_app)\.[jt]sx?$/.test(f));
  const fromLayout = (file: string) => (source: string) => posix.join(UP, posix.dirname(file), source);
  const css = layouts
    .flatMap((f) => [...readFileSync(join(root, f), 'utf8').matchAll(/import ['"](\.[^'"]+\.s?css)['"]/g)].map(([, css]) => fromLayout(f)(css)));
  files['src/main.tsx'] = css.map((file) => `import '${file}';\n`).join('') + MAIN;
  // With both directories, `app` is the newer one.
  const [layout] = layouts;
  const { code: providers, skipped } = layout ? layoutProviders(readFileSync(join(root, layout), 'utf8'), layout, fromLayout(layout)) : { skipped: [] };
  if (providers) {
    files['src/providers.tsx'] = providers;
    files['src/main.tsx'] = files['src/main.tsx'].replace("from 'virtual:mnwui/screens';\n", "from 'virtual:mnwui/screens';\nimport { LayoutProviders } from './providers';\n").replace('bundleVersion });', 'bundleVersion, wrapper: LayoutProviders });');
  }
  if (skipped.length > 0) notes.push(`${layout} の ${skipped.join('、')} は、layoutの中の値を受け取るので引き継いでいません。必要なら mobile/web/src/main.tsx の \`wrapper\` に渡してください`);
  return { files, notes };
}

const MAIN = `import { startApp } from '@mnwui/react';
import { bundleVersion, screens } from 'virtual:mnwui/screens';

void startApp({ screens, bundleVersion });
`;

const INDEX = `<!doctype html>
<html lang="ja">
  <head>
    <meta charset="utf-8" />
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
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
      '@types/react': `^${major}.0.0`, '@types/react-dom': `^${major}.0.0`, '@vitejs/plugin-react': '^6.3.1', typescript: '^7.1.2', vite: '^8.4.4',
    },
  }, null, 2)}\n`;
}

function viteConfig(root: string, names: AppNames, dependencies: Record<string, string>): string {
  const isNext = dependencies.next !== undefined;
  const isCra = dependencies['react-scripts'] !== undefined;
  const tailwind = majorOf(dependencies.tailwindcss) ?? 0;
  const tailwindConfig = readdirSync(root).find((file) => /^tailwind\.config\.[cm]?[jt]s$/.test(file));
  const isOldTailwind = tailwind === 3 && tailwindConfig !== undefined;
  const hasJsx = sourceFiles(root).some((file) => file.endsWith('.js') && /<[A-Za-z>]/.test(readFileSync(join(root, file), 'utf8')));
  const imports = [
    (tailwind >= 4 || isOldTailwind || isCra) && "import { resolve } from 'node:path';",
    isNext && "import { nextAdapter } from '@mnwui/adapters/next';",
    "import { mnwui } from '@mnwui/vite';",
    tailwind >= 4 && "import tailwindcss from '@tailwindcss/vite';",
    "import react from '@vitejs/plugin-react';",
    `import { defineConfig${isCra ? ', loadEnv' : ''}${tailwind >= 4 ? ', type Plugin' : ''} } from 'vite';`,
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
  const plugins = ['react()', tailwind >= 4 && 'tailwindSource, tailwindcss()', isNext && 'nextAdapter()'].filter(Boolean).join(', ');
  const shared = ['@mnwui/react', '@mnwui/adapters', ...SHARED.filter((name) => dependencies[name])];
  const config = `{${isOldTailwind ? '\n  root: import.meta.dirname,' : ''}
  plugins: [${plugins}, mnwui({
    bundleVersion: '1.0.0',
    tabs: [{ id: 'home', title: 'ホーム', url: '/', systemIcon: 'house' }],${hasJsx ? '\n    jsxInJs: true,' : ''}
  })],
  // The code, the public files and the .env files of the web app.
  publicDir: '../../public',
  envDir: '../..',
  resolve: {
    tsconfigPaths: true,
    // The web app has its own copy of these. There must be one of each.
    dedupe: ${JSON.stringify(shared).replaceAll('"', "'").replaceAll(',', ', ')},
  },
  server: { fs: { allow: ['../..'] } },${isOldTailwind ? `
  css: { postcss: { plugins: [tailwindcss({ config: './${tailwindConfig}' })] } },` : ''}${isCra ? `
  define: Object.fromEntries(Object.entries(loadEnv(mode, resolve(import.meta.dirname, '../..'), 'REACT_APP_')).map(([key, value]) => [\`process.env.\${key}\`, JSON.stringify(value)])),` : ''}
}`;
  return `${imports}\n${setup ? `${setup}\n` : ''}\nexport default defineConfig(${isCra ? `({ mode }) => (${config})` : config});\n`;
}
