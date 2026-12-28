#!/usr/bin/env node
// Takes a copy of examples/starter through the life of web bundle updates, as docs/updates.md describes them.
//
//   node tools/check-updates.mjs build <app>             builds later versions of <app>/web into <app>/web/updates
//   node tools/check-updates.mjs configure <app>         gives both native projects the feed and a new key
//   node tools/check-updates.mjs run <app> ios <Starter.app>       on the booted simulator
//   node tools/check-updates.mjs run <app> android <debug.apk>     on the connected emulator
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';

const PORT = 8790;
const FEED = `http://localhost:${PORT}/release.json`;
const root = join(import.meta.dirname, '..');
const [command, app, platform, binary] = process.argv.slice(2);
const cdn = join(app, 'cdn-updates');
const key = join(app, 'update-key.pem');
const nextKey = join(app, 'next-update-key.pem');

const sh = (file, args, options) => execFileSync(file, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...options });
const release = (...args) => sh(process.execPath, [join(root, 'packages/release/src/cli.ts'), ...args]).trim();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function edit(file, changes) {
  let text = readFileSync(join(app, file), 'utf8');
  for (const [from, to] of changes) {
    if (!text.includes(from)) throw new Error(`${file} has no ${from}`);
    text = text.replace(from, () => to);
  }
  writeFileSync(join(app, file), text);
}

// ---- Preparing ----

function build() {
  const originals = ['web/vite.config.ts', 'web/src/screens/home.tsx', 'web/src/main.tsx'].map((file) => [file, readFileSync(join(app, file), 'utf8')]);
  const version = (name, changes) => {
    edit('web/vite.config.ts', [["bundleVersion: '1.0.0'", `bundleVersion: '${name}'`]]);
    for (const [file, ...change] of changes) edit(file, [change]);
    sh(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', `updates/${name}`], { cwd: join(app, 'web') });
    for (const [file, text] of originals) writeFileSync(join(app, file), text);
  };
  version('1.1.0', [['web/src/screens/home.tsx', "title: '商品'", "title: '新しい商品'"]]);
  version('1.2.0', [['web/src/main.tsx', 'void startApp(', "if (bundleVersion) throw new Error('broken on purpose');\nvoid startApp("]]);
  version('1.3.0', [['web/src/screens/home.tsx', "title: '商品'", "title: 'おすすめの商品'"]]);
}

function configure() {
  const publicKey = release('keygen', '--key', key);
  edit('ios/Starter/App.swift', [['        configuration.session = Session()\n',
    `        configuration.session = Session()\n        configuration.updates = UpdateConfiguration(url: URL(string: "${FEED}")!, publicKey: "${publicKey}")\n`]]);
  edit('android/app/src/main/kotlin/com/example/starter/MainActivity.kt', [
    ['                session = Session(this),\n', `                session = Session(this),\n                updates = UpdateConfiguration(url = "${FEED}", publicKey = "${publicKey}"),\n`],
    ['import dev.mnwui.shell.ShellConfiguration\n', 'import dev.mnwui.shell.ShellConfiguration\nimport dev.mnwui.shell.UpdateConfiguration\n'],
  ]);
}

// ---- Running ----

const devices = {
  ios: () => {
    const id = 'com.example.starter';
    const simctl = (...args) => sh('xcrun', ['simctl', ...args]);
    const quietly = (...args) => { try { simctl(...args); } catch { /* not running or not installed */ } };
    quietly('uninstall', 'booted', id);
    simctl('install', 'booted', binary);
    const data = join(simctl('get_app_container', 'booted', id, 'data').trim(), 'Library/Application Support/mnwui');
    return {
      stop: () => quietly('terminate', 'booted', id),
      start: () => simctl('launch', 'booted', id),
      read: (file) => (existsSync(join(data, file)) ? readFileSync(join(data, file), 'utf8') : undefined),
      log: () => simctl('spawn', 'booted', 'log', 'show', '--last', '2m', '--predicate', 'process == "Starter"', '--style', 'compact').split('\n').slice(-60).join('\n'),
    };
  },
  android: () => {
    const id = 'com.example.starter';
    const adb = (...args) => sh('adb', args);
    try { adb('uninstall', id); } catch { /* not installed */ }
    adb('install', binary);
    adb('reverse', `tcp:${PORT}`, `tcp:${PORT}`);
    return {
      stop: () => adb('shell', 'am', 'force-stop', id),
      start: () => adb('shell', 'am', 'start', '-W', '-n', `${id}/.MainActivity`),
      read: (file) => { try { return adb('exec-out', 'run-as', id, 'cat', `no_backup/mnwui/${file}`); } catch { return undefined; } },
      log: () => adb('logcat', '-d', '-v', 'brief', '*:W').split('\n').slice(-60).join('\n'),
    };
  },
};

async function run() {
  // Any static file host works: this one only answers with files, and counts.
  const requests = [];
  let connections = 0;
  const server = createServer((request, response) => {
    const file = join(cdn, new URL(request.url, FEED).pathname);
    const data = existsSync(file) ? readFileSync(file) : undefined;
    requests.push({ path: request.url.slice(1), size: data?.length ?? 0, found: data !== undefined });
    response.writeHead(data ? 200 : 404, { 'Content-Length': data?.length ?? 0 }).end(data);
  }).on('connection', () => { connections++; });
  await new Promise((resolve) => server.listen(PORT, resolve));

  const device = devices[platform]();
  const state = () => {
    const json = (file) => { try { return JSON.parse(device.read(file)); } catch { return undefined; } };
    const { installed, pending, attempts, rejected = [] } = json('state.json') ?? {};
    const version = (bundle) => (bundle ? json(`bundles/${bundle.id}/mnwui.json`)?.bundleVersion : undefined);
    return { installed: version(installed) ?? '1.0.0', pending: version(pending), attempts, rejected: rejected.length };
  };
  const until = async (what, reached) => {
    for (const end = Date.now() + 120_000; Date.now() < end; await sleep(500)) if (reached()) return;
    throw new Error(`${what} never happened: ${JSON.stringify(state())}\n${JSON.stringify(requests)}\n${device.log()}`);
  };
  const launch = () => {
    device.stop();
    requests.length = connections = 0;
    device.start();
  };
  const feedRead = () => requests.some(({ path }) => path === 'release.json');
  /** Launches and waits for the download, then reports what it took. */
  const download = async (version) => {
    launch();
    await until(`the download of ${version}`, () => state().pending === version);
    if (requests.some(({ found }) => !found)) throw new Error(`missing on the host: ${JSON.stringify(requests)}`);
    const files = requests.filter(({ path }) => path !== 'release.json');
    const total = (list) => list.reduce((sum, { size }) => sum + size, 0);
    const deltas = files.filter(({ path }) => path.startsWith('deltas/')).length;
    console.log(`${version}: ${files.length} files (${deltas} deltas), ${total(files)} bytes, feed ${total(requests) - total(files)} bytes, ${connections} connections`);
    if (deltas === 0) throw new Error('no file came as a delta');
  };
  const starts = async (version) => {
    launch();
    await until(`the first screen of ${version}`, () => state().installed === version && state().attempts === undefined && feedRead());
    console.log(`${version} runs`);
  };
  const options = ['--out', cdn, '--key', key];
  const publish = (version, ...more) => console.log(release('publish', join(app, 'web/updates', version), ...options, ...more));

  try {
    // The bundle inside the app is published too, so that updates can be described by it.
    console.log(release('publish', join(app, 'web/dist'), ...options));
    await starts('1.0.0');

    publish('1.1.0', '--rollout', '0');
    launch();
    await until('the check', feedRead);
    await sleep(3000);
    if (state().pending) throw new Error('a device outside the rollout took the release');
    console.log(release('rollout', '1', ...options));
    await download('1.1.0');
    await starts('1.1.0');

    publish('1.2.0');
    await download('1.2.0');
    for (const attempt of [1, 2]) {
      launch();
      await until(`launch ${attempt} of the broken release`, () => state().installed === '1.2.0' && state().attempts === attempt);
      // Long enough for the first screen of a working one.
      await sleep(8000);
      if (state().attempts !== attempt) throw new Error(`the broken release counts as working: ${JSON.stringify(state())}`);
    }
    await starts('1.1.0');
    if (state().rejected !== 1) throw new Error('the broken release may come back');
    console.log('1.2.0 was dropped by the device');

    // The next key signs along. This app only knows the first one.
    release('keygen', '--key', nextKey);
    options.push('--key', nextKey);
    console.log(release('resign', ...options));
    publish('1.3.0');
    await download('1.3.0');
    await starts('1.3.0');

    console.log(release('rollback', '1.1.0', ...options));
    await download('1.1.0');
    await starts('1.1.0');
    console.log('updates: ok');
  } finally {
    device.stop();
    server.closeAllConnections();
    server.close();
  }
}

await { build, configure, run }[command]();
