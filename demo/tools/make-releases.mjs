#!/usr/bin/env node
// Builds the web bundles the OTA items need into demo/releases, one directory per case.
// Run after the embedded bundle was built: updates have to be newer than it.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { generateKeys, publish } from '../../packages/release/src/index.ts';

const web = fileURLToPath(new URL('../web', import.meta.url));
const releases = fileURLToPath(new URL('../releases', import.meta.url));
rmSync(releases, { recursive: true, force: true });

const update = join(mkdtempSync(join(tmpdir(), 'mnwui-')), 'dist');
execFileSync('npx', ['vite', 'build', '--outDir', update, '--logLevel', 'error'], {
  cwd: web, stdio: 'inherit', env: { ...process.env, DEMO_BUNDLE_VERSION: '2.0.0' },
});

const { privateKey: key, publicKey } = generateKeys();
const release = (name, change = () => {}, signingKey = key) => {
  const dist = `${update}-${name}`;
  cpSync(update, dist, { recursive: true });
  change(dist);
  publish(dist, { out: join(releases, name), key: signingKey });
  return join(releases, name);
};
const editManifest = (dist, values) => {
  const file = join(dist, 'mnwui.json');
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), ...values }));
};

release('good');
release('wrong-key', undefined, generateKeys().privateKey);
const tampered = join(release('tampered'), 'files');
// A sound archive of the right size, so that only the signed hash of the content can tell.
for (const file of readdirSync(tampered)) {
  const content = inflateRawSync(readFileSync(join(tampered, file)));
  content[0] ^= 1;
  writeFileSync(join(tampered, file), deflateRawSync(content));
}
release('newer-shell', (dist) => editManifest(dist, { minShellVersion: '99.0.0' }));
release('broken', (dist) => {
  editManifest(dist, { bundleVersion: '3.0.0' });
  const html = join(dist, 'index.html');
  writeFileSync(html, readFileSync(html, 'utf8').replace(/<script[^>]*><\/script>/g, ''));
});
writeFileSync(join(releases, 'public-key.txt'), publicKey);
