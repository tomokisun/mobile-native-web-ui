// Writes packages/bridge/fixtures/release, which the iOS and Android tests read as what the CLI publishes:
// 1.0.0 stands for the bundle inside the app and 1.1.0 for an update. Run it again when the format changes.
import { cpSync, mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateKeys, publish } from '../src/index.ts';

const fixture = join(import.meta.dirname, '../../bridge/fixtures/release');
const root = mkdtempSync(join(tmpdir(), 'mnwui-fixture-'));
const { privateKey: key, publicKey } = generateKeys();
const { privateKey: nextKey, publicKey: nextPublicKey } = generateKeys();

function build(version: string, name: string, text: string): string {
  const dist = join(root, version);
  mkdirSync(join(dist, 'assets'), { recursive: true });
  writeFileSync(join(dist, 'mnwui.json'), JSON.stringify({ version: 1, bundleVersion: version, minShellVersion: '0.1.0', tabs: [], routes: [] }));
  writeFileSync(join(dist, 'index.html'), '<!doctype html>');
  writeFileSync(join(dist, name), `${Array.from({ length: 120 }, (_, i) => `export const v${i}=${i * 31}`).join(';\n')};\n${text}`);
  return dist;
}

const out = join(root, 'out');
const embedded = build('1.0.0', 'assets/app-AAAAAAAA.js', "run('1.0.0')");
publish(embedded, { out, key, now: 1000 });
const release = publish(build('1.1.0', 'assets/app-BBBBBBBB.js', "run('更新')"), { out, key: `${key}\n${nextKey}`, now: 2000 });
// The script can only come from its delta, and the manifest only from the whole file.
unlinkSync(join(out, 'files', release.files.find((file) => file.path.startsWith('assets/'))!.sha256));
const manifest = release.files.find((file) => file.path === 'mnwui.json')!;
for (const { base } of manifest.deltas ?? []) writeFileSync(join(out, 'deltas', `${base}-${manifest.sha256}`), 'broken');

rmSync(fixture, { recursive: true, force: true });
cpSync(out, fixture, { recursive: true });
rmSync(join(fixture, 'history'), { recursive: true });
cpSync(embedded, join(fixture, 'embedded'), { recursive: true });
writeFileSync(join(fixture, 'public-key.txt'), `${publicKey}\n`);
writeFileSync(join(fixture, 'next-public-key.txt'), `${nextPublicKey}\n`);
rmSync(root, { recursive: true });
