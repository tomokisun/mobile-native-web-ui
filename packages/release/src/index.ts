import type { Manifest, Release, ReleaseFeed, ReleaseFile, SignedRelease } from '@mnwui/bridge/contract';
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';

export const FEED_FILE = 'release.json';

export interface ReleaseOptions {
  /** Directory served to apps. Holds the feed, `files/` and `history/`. */
  out: string;
  /** PEM of the P-256 private key. */
  key: string;
  now?: number;
}

/** The public key goes into the app, the private key stays in CI. */
export function generateKeys(): { privateKey: string; publicKey: string } {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
  return { privateKey: pem, publicKey: publicKeyOf(pem) };
}

/** Base64 of the DER SubjectPublicKeyInfo, as the shells take it. */
export const publicKeyOf = (key: string): string =>
  createPublicKey(createPrivateKey(key)).export({ type: 'spki', format: 'der' }).toString('base64');

/** Adds a Vite build to the feed. */
export function publish(dist: string, { rollout = 1, ...options }: ReleaseOptions & { rollout?: number }): Release {
  const manifest = JSON.parse(readFileSync(join(dist, 'mnwui.json'), 'utf8')) as Manifest;
  const { bundleVersion, minShellVersion } = manifest;
  const release: Release = { version: 1, bundleVersion, minShellVersion, createdAt: nextTime(options), rollout: share(rollout), files: [] };
  if (existsSync(historyFile(options.out, bundleVersion))) throw new Error(`${bundleVersion} is already published; raise bundleVersion`);
  mkdirSync(join(options.out, 'files'), { recursive: true });
  release.files = listFiles(dist).map((path): ReleaseFile => {
    const data = readFileSync(join(dist, path));
    const sha256 = createHash('sha256').update(data).digest('hex');
    const target = join(options.out, 'files', sha256);
    if (!existsSync(target)) copyFileSync(join(dist, path), target);
    return { path, sha256, size: data.length };
  });
  writeFeed(options, release, readFeed(options.out));
  return release;
}

/** Changes the share of devices that get the newest release. */
export function setRollout(rollout: number, options: ReleaseOptions): Release {
  const [newest, ...rest] = readFeed(options.out);
  if (!newest) throw new Error('nothing is published yet');
  const release = { ...decode(newest), createdAt: nextTime(options), rollout: share(rollout) };
  writeFeed(options, release, rest);
  return release;
}

/** Sends every device back to an earlier release. */
export function rollBack(bundleVersion: string, options: ReleaseOptions): Release {
  const file = historyFile(options.out, bundleVersion);
  if (!existsSync(file)) throw new Error(`${bundleVersion} was never published`);
  const target = JSON.parse(readFileSync(file, 'utf8')) as Release;
  const older = readFeed(options.out).filter((entry) => decode(entry).createdAt < target.createdAt);
  const release = { ...target, createdAt: nextTime(options), rollout: 1 };
  writeFeed(options, release, older);
  return release;
}

export const decode = (entry: SignedRelease): Release => JSON.parse(Buffer.from(entry.payload, 'base64').toString('utf8')) as Release;

export function readFeed(out: string): SignedRelease[] {
  const file = join(out, FEED_FILE);
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as ReleaseFeed).releases : [];
}

function writeFeed({ out, key }: ReleaseOptions, release: Release, others: SignedRelease[]): void {
  const payload = Buffer.from(JSON.stringify(release));
  const entry: SignedRelease = { payload: payload.toString('base64'), signature: sign('sha256', payload, key).toString('base64') };
  const releases = [entry];
  // An older release stays only for the devices that the newer ones leave out.
  for (const other of others) {
    const { minShellVersion } = decode(other);
    const covered = releases.map(decode).some((kept) => kept.rollout === 1 && compareVersions(kept.minShellVersion, minShellVersion) <= 0);
    if (!covered) releases.push(other);
  }
  mkdirSync(join(out, 'history'), { recursive: true });
  writeFileSync(historyFile(out, release.bundleVersion), JSON.stringify(release, null, 2));
  // Apps may read the feed at any moment, so it changes in one step.
  writeFileSync(join(out, `${FEED_FILE}.tmp`), JSON.stringify({ releases } satisfies ReleaseFeed, null, 2));
  renameSync(join(out, `${FEED_FILE}.tmp`), join(out, FEED_FILE));
}

/** Shells only move to newer releases, so times never go back even when clocks do. */
function nextTime({ out, now = Date.now() }: ReleaseOptions): number {
  return Math.max(now, ...readFeed(out).map((entry) => decode(entry).createdAt + 1));
}

function share(rollout: number): number {
  if (!(rollout >= 0 && rollout <= 1)) throw new Error('rollout must be between 0 and 1');
  return rollout;
}

function historyFile(out: string, bundleVersion: string): string {
  if (!/^[\w.+-]+$/.test(bundleVersion)) throw new Error(`bundleVersion "${bundleVersion}" cannot be a file name`);
  return join(out, 'history', `${bundleVersion}.json`);
}

function listFiles(directory: string): string[] {
  return readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(join(directory, sep).length).split(sep).join('/'))
    .sort();
}

export function compareVersions(a: string, b: string): number {
  const [x, y] = [a, b].map((version) => version.split('.').map((part) => parseInt(part, 10) || 0));
  for (let i = 0; i < Math.max(x!.length, y!.length); i++) {
    const difference = (x![i] ?? 0) - (y![i] ?? 0);
    if (difference) return difference;
  }
  return 0;
}
