// @vitest-environment node
import { createPublicKey, verify } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, expect, test } from 'vitest';
import { compareVersions, decode, generateKeys, publicKeyOf, publish, readFeed, rollBack, setRollout } from '../src/index.ts';

const { privateKey: key, publicKey } = generateKeys();
let root: string;
let out: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'mnwui-release-'));
  out = join(root, 'out');
});

function build(bundleVersion: string, script = bundleVersion, minShellVersion = '0.1.0'): string {
  const dist = join(root, `dist-${bundleVersion}`);
  mkdirSync(join(dist, 'assets'), { recursive: true });
  writeFileSync(join(dist, 'mnwui.json'), JSON.stringify({ version: 1, bundleVersion, minShellVersion, tabs: [], routes: [] }));
  writeFileSync(join(dist, 'index.html'), '<!doctype html>');
  writeFileSync(join(dist, 'assets/app.js'), script);
  return dist;
}
const feed = () => readFeed(out).map(decode).map((r) => [r.bundleVersion, r.rollout]);

test('publishes a signed release with content-addressed files', () => {
  const release = publish(build('1.0.0'), { out, key });
  expect(release.files.map((f) => f.path)).toEqual(['assets/app.js', 'index.html', 'mnwui.json']);
  for (const file of release.files) expect(readFileSync(join(out, 'files', file.sha256)).length).toBe(file.size);
  const [entry] = readFeed(out);
  const spki = createPublicKey({ key: Buffer.from(publicKeyOf(key), 'base64'), format: 'der', type: 'spki' });
  expect(publicKeyOf(key)).toBe(publicKey);
  expect(verify('sha256', Buffer.from(entry!.payload, 'base64'), spki, Buffer.from(entry!.signature, 'base64'))).toBe(true);
});

test('keeps the previous release while the new one rolls out', () => {
  publish(build('1.0.0'), { out, key });
  publish(build('1.1.0'), { out, key, rollout: 0.1 });
  expect(feed()).toEqual([['1.1.0', 0.1], ['1.0.0', 1]]);
  const before = decode(readFeed(out)[0]!).createdAt;
  setRollout(1, { out, key });
  expect(feed()).toEqual([['1.1.0', 1]]);
  expect(decode(readFeed(out)[0]!).createdAt).toBeGreaterThan(before);
});

test('keeps a release for shells the new one does not support', () => {
  publish(build('1.0.0'), { out, key });
  publish(build('2.0.0', 'x', '0.2.0'), { out, key });
  expect(feed()).toEqual([['2.0.0', 1], ['1.0.0', 1]]);
});

test('rolls back past a clock that went backwards', () => {
  publish(build('1.0.0'), { out, key, now: 1000 });
  publish(build('1.1.0'), { out, key, now: 2000 });
  expect(rollBack('1.0.0', { out, key, now: 500 }).createdAt).toBe(2001);
  expect(feed()).toEqual([['1.0.0', 1]]);
  expect(() => rollBack('0.9.0', { out, key })).toThrow('never published');
});

test('refuses to reuse a version and bad input', () => {
  const dist = build('1.0.0');
  publish(dist, { out, key });
  expect(() => publish(dist, { out, key })).toThrow('already published');
  expect(() => publish(build('1.1.0'), { out, key, rollout: 10 })).toThrow('between 0 and 1');
  expect(existsSync(join(out, 'history/1.1.0.json'))).toBe(false);
  expect(compareVersions('0.10.0', '0.9')).toBeGreaterThan(0);
  expect(compareVersions('1.0', '1.0.0')).toBe(0);
});
