// @vitest-environment node
import { createPublicKey, randomBytes, verify } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { beforeEach, expect, test } from 'vitest';
import { applyDelta, encodeDelta } from '../src/delta.ts';
import { compareVersions, decode, generateKeys, publicKeyOf, publish, readFeed, resign, rollBack, setRollout, splitKeys } from '../src/index.ts';

const { privateKey: key, publicKey } = generateKeys();
let root: string;
let out: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'mnwui-release-'));
  out = join(root, 'out');
});

function build(bundleVersion: string, script = bundleVersion, minShellVersion = '0.1.0', scriptPath = 'assets/app.js'): string {
  const dist = join(root, `dist-${bundleVersion}`);
  mkdirSync(join(dist, 'assets'), { recursive: true });
  writeFileSync(join(dist, 'mnwui.json'), JSON.stringify({ version: 1, bundleVersion, minShellVersion, tabs: [], routes: [] }));
  writeFileSync(join(dist, 'index.html'), '<!doctype html>');
  writeFileSync(join(dist, scriptPath), script);
  return dist;
}
/** What a shell with this key does with the feed. */
const accepts = (publicKey: string) => {
  const spki = createPublicKey({ key: Buffer.from(publicKey, 'base64'), format: 'der', type: 'spki' });
  return readFeed(out).every(({ payload, signatures }) =>
    signatures.some((signature) => verify('sha256', Buffer.from(payload, 'base64'), spki, Buffer.from(signature, 'base64'))));
};
const feed = () => readFeed(out).map(decode).map((r) => [r.bundleVersion, r.rollout]);

test('publishes a signed release with content-addressed files', () => {
  const release = publish(build('1.0.0'), { out, key });
  expect(release.files.map((f) => f.path)).toEqual(['assets/app.js', 'index.html', 'mnwui.json']);
  for (const file of release.files) expect(inflateRawSync(readFileSync(join(out, 'files', file.sha256))).length).toBe(file.size);
  expect(publicKeyOf(key)).toBe(publicKey);
  expect(accepts(publicKey)).toBe(true);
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

test('describes a file by an earlier one', () => {
  const base = Buffer.from(Array.from({ length: 300 }, (_, i) => `function f${i}(){return ${i * 7}}`).join(';'));
  const targets = [
    base,
    Buffer.from(base.toString().replace('f12(', 'renamed(').replace('return 700', 'return "たくさん"')),
    Buffer.concat([base.subarray(4000), base.subarray(0, 4000)]),
    Buffer.concat([randomBytes(300), base.subarray(10, 900), randomBytes(5)]),
    randomBytes(2000), Buffer.alloc(100_000), Buffer.alloc(0),
  ];
  for (const target of targets) {
    for (const from of [base, Buffer.alloc(0), Buffer.alloc(50_000)]) {
      const delta = encodeDelta(from, target);
      expect(applyDelta(from, delta).equals(target)).toBe(true);
      // The shells refuse longer ones.
      expect(delta.length).toBeLessThanOrEqual(target.length * 2 + 64);
    }
  }
  expect(encodeDelta(base, targets[1]!).length).toBeLessThan(60);
});

const script = (change: string) => Array.from({ length: 200 }, (_, i) => `export const v${i}=${i * 31}`).join(';') + change;
const versionIn = (version: string) => join(out, 'history', `${version}.json`);

test('offers small downloads from earlier releases, whatever Vite calls the file', () => {
  publish(build('1.0.0', script('a'), '0.1.0', 'assets/app-AAAA_AAA.js'), { out, key, now: 1 });
  for (const minor of [1, 2, 3]) publish(build(`1.${minor}.0`, script(`b${minor}`), '0.1.0', `assets/app-BBBB-BB${minor}.js`), { out, key, now: 1 + minor });
  const dist = build('1.4.0', script('c'), '0.1.0', 'assets/app-CCCCCCCC.js');
  const paths = (files: { path: string; deltas?: { path: string }[] }[]) => files.find((f) => f.path.startsWith('assets/'))!.deltas!.map((d) => d.path);
  const release = publish(dist, { out, key, now: 9, from: ['1.0.0'] });
  expect(paths(release.files)).toEqual(['assets/app-BBBB-BB3.js', 'assets/app-BBBB-BB2.js', 'assets/app-BBBB-BB1.js', 'assets/app-AAAA_AAA.js']);
  expect(release.files.find((f) => f.path === 'index.html')!.deltas).toBeUndefined();
  for (const file of release.files) {
    for (const { base, path } of file.deltas ?? []) {
      const old = JSON.parse(Buffer.from(JSON.parse(readFileSync(versionIn('1.3.0'), 'utf8')).payload, 'base64').toString()).files.find((f: { path: string }) => f.path === path);
      if (!old?.sha256.startsWith(base)) continue;
      const before = inflateRawSync(readFileSync(join(out, 'files', old.sha256)));
      const delta = inflateRawSync(readFileSync(join(out, 'deltas', `${base}-${file.sha256}`)));
      expect(applyDelta(before, delta).equals(readFileSync(join(dist, file.path)))).toBe(true);
    }
  }
  // Going back is small too.
  expect(paths(rollBack('1.3.0', { out, key }).files)[0]).toBe('assets/app-CCCCCCCC.js');
  expect(() => publish(build('1.5.0'), { out, key, from: ['0.1.0'] })).toThrow('0.1.0 was never published');
});

test('moves to a new key', () => {
  const next = generateKeys();
  const both = `${key}\n${next.privateKey}`;
  expect(splitKeys(both)).toHaveLength(2);
  publish(build('1.0.0'), { out, key });
  publish(build('1.1.0'), { out, key });
  expect(accepts(next.publicKey)).toBe(false);
  expect(() => setRollout(1, { out, key: next.privateKey })).toThrow('not signed with this key');
  resign({ out, key: both });
  expect([accepts(publicKey), accepts(next.publicKey)]).toEqual([true, true]);
  publish(build('1.2.0'), { out, key: next.privateKey });
  expect([accepts(publicKey), accepts(next.publicKey)]).toEqual([false, true]);
  rollBack('1.0.0', { out, key: next.privateKey });
  expect(feed()).toEqual([['1.0.0', 1]]);
});

test('does not sign what someone else put on the host', () => {
  publish(build('1.0.0'), { out, key });
  publish(build('1.1.0'), { out, key });
  const other = join(root, 'other');
  publish(build('0.9.0'), { out: other, key: generateKeys().privateKey });
  writeFileSync(versionIn('1.0.0'), readFileSync(join(other, 'history/0.9.0.json')));
  expect(() => rollBack('1.0.0', { out, key })).toThrow('not signed with this key');
  // Signed with the right key, but another release.
  writeFileSync(versionIn('1.0.0'), readFileSync(versionIn('1.1.0')));
  expect(() => rollBack('1.0.0', { out, key })).toThrow('holds 1.1.0');
});
