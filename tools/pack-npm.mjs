#!/usr/bin/env node
// Builds the npm packages into .release/npm/*.tgz. Inside the repository the packages run from
// their TypeScript sources, but Node refuses to strip types under node_modules, so users get JS.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const out = join(root, '.release');
const tarballs = join(out, 'npm');
const PACKAGES = ['bridge', 'react', 'vite', 'adapters', 'testing', 'release', 'cli', 'codegen', 'extras'];
const DESCRIPTIONS = {
  bridge: 'Typed bridge between a native shell and React screens',
  react: 'React screens for the MobileNativeWebUI shell',
  vite: 'Vite plugin that collects screens into a route manifest',
  adapters: 'Connects web routers, Next.js components and stores to native screens',
  testing: 'Plays the native shell for tests in Vitest and Playwright and for stories in Storybook',
  codegen: 'Turns the TypeScript contract of a native module into Swift and Kotlin',
  extras: 'Clipboard, files, codes, contacts and calendar for React screens',
  cli: 'Starts an app, adds one to an existing React app and finds what will not work in it',
  release: 'Signs web bundles and rolls them out to apps',
};

const { license } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const run = (command, args, cwd = root) => execFileSync(command, args, { cwd, stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' });
const files = (dir, extension) => readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith(extension));

/** What `mnwui new` copies. npm never packs a `.gitignore`, so it goes under another name. */
function copyTemplate(to) {
  for (const file of run('git', ['ls-files', '--cached', '--others', '--exclude-standard'], join(root, 'examples/starter')).trim().split('\n')) {
    cpSync(join(root, 'examples/starter', file), join(to, file.replace(/\.gitignore$/, 'gitignore')));
  }
}

rmSync(out, { recursive: true, force: true });
mkdirSync(tarballs, { recursive: true });
run(join(root, 'node_modules/.bin/tsc'), ['-p', 'packages/tsconfig.build.json']);

for (const name of PACKAGES) {
  const source = join(root, 'packages', name);
  const stage = join(out, 'stage', name);
  const dist = join(stage, 'dist');
  cpSync(join(out, 'build', name, 'src'), dist, { recursive: true });
  for (const css of files(join(source, 'src'), '.css')) cpSync(join(source, 'src', css), join(dist, css));
  // TypeScript rewrites `./x.ts` in JS but leaves it in declarations.
  for (const file of files(dist, '.d.ts')) {
    const text = readFileSync(join(dist, file), 'utf8');
    writeFileSync(join(dist, file), text.replace(/((?:from|import\() ?['"]\.[^'"]*)\.tsx?(?=['"])/g, '$1.js'));
  }

  const { private: _, devDependencies, ...manifest } = JSON.parse(readFileSync(join(source, 'package.json'), 'utf8'));
  const built = (path) => path.replace(/^\.\/src\/(.*)\.tsx?$/, './dist/$1');
  const exports = Object.fromEntries(Object.entries(manifest.exports).map(([key, path]) =>
    [key, path.endsWith('.d.ts') ? { types: path } : { types: `${built(path)}.d.ts`, default: `${built(path)}.js` }]));
  if (name === 'cli') copyTemplate(join(stage, 'template'));
  const extra = readdirSync(source).filter((f) => f.endsWith('.d.ts'));
  for (const file of extra) cpSync(join(source, file), join(stage, file));
  if (existsSync(join(root, 'LICENSE'))) cpSync(join(root, 'LICENSE'), join(stage, 'LICENSE'));

  writeFileSync(join(stage, 'package.json'), `${JSON.stringify({
    ...manifest,
    description: DESCRIPTIONS[name],
    license,
    repository: { type: 'git', url: 'git+https://github.com/tomokisun/mobile-native-web-ui.git', directory: `packages/${name}` },
    exports,
    ...(manifest.sideEffects && { sideEffects: manifest.sideEffects.map((path) => (path.startsWith('./src/') ? `${built(path)}.js` : path)) }),
    ...(manifest.bin && { bin: Object.fromEntries(Object.entries(manifest.bin).map(([key, path]) => [key, `${built(path)}.js`])) }),
    files: ['dist', ...extra, ...(name === 'cli' ? ['template'] : [])],
    publishConfig: { access: 'public' },
  }, null, 2)}\n`);
  writeFileSync(join(stage, 'README.md'), `# ${manifest.name}\n\n${DESCRIPTIONS[name]}. See the [guide](https://github.com/tomokisun/mobile-native-web-ui/blob/main/docs/getting-started.md).\n`);
  console.log(run('npm', ['pack', '--silent', '--pack-destination', tarballs], stage).trim());
}
