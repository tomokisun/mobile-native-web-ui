import type { Manifest, Release, ReleaseDelta, ReleaseFeed, ReleaseFile, SignedRelease } from '@mnwui/bridge/contract';
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { encodeDelta } from './delta.ts';

export const FEED_FILE = 'release.json';
/** Most devices run one of the newest releases, so older ones get whole files. */
const DELTA_RELEASES = 3;

export interface ReleaseOptions {
  /** Directory served to apps. Holds the feed, `files/`, `deltas/` and `history/`. */
  out: string;
  /** PEM of one or more P-256 private keys. Releases are signed with each, so apps with any of them accept them. */
  key: string;
  now?: number;
}

export interface PublishOptions extends ReleaseOptions {
  rollout?: number;
  /** Bundle versions to make small downloads from, besides the newest ones. Name those inside apps in use. */
  from?: string[];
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

/** The keys in a PEM text. */
export function splitKeys(pem: string): string[] {
  const keys = pem.match(/-----BEGIN [A-Z ]+-----[^-]+-----END [A-Z ]+-----/g);
  if (!keys) throw new Error('the key is not in PEM format');
  return keys;
}

/** Adds a Vite build to the feed. */
export function publish(dist: string, { rollout = 1, from = [], ...options }: PublishOptions): Release {
  const manifest = JSON.parse(readFileSync(join(dist, 'mnwui.json'), 'utf8')) as Manifest;
  const { bundleVersion, minShellVersion } = manifest;
  if (existsSync(historyFile(options.out, bundleVersion))) throw new Error(`${bundleVersion} is already published; raise bundleVersion`);
  const release: Release = { version: 1, bundleVersion, minShellVersion, createdAt: nextTime(options), rollout: share(rollout), files: [] };
  const bases = earlierReleases(options, bundleVersion, from);
  const contents = listFiles(dist).map((path) => ({ path, data: readFileSync(join(dist, path)) }));
  release.files = contents.map(({ path, data }): ReleaseFile => {
    const sha256 = hash(data);
    writeOnce(join(options.out, 'files'), sha256, () => deflateRawSync(data, { level: 9 }));
    return withDeltas(options.out, { path, sha256, size: data.length }, data, bases);
  });
  writeFeed(options, release, readReleases(options));
  return release;
}

/** Changes the share of devices that get the newest release. */
export function setRollout(rollout: number, options: ReleaseOptions): Release {
  const [newest, ...rest] = readReleases(options);
  if (!newest) throw new Error('nothing is published yet');
  const release = { ...newest, createdAt: nextTime(options), rollout: share(rollout) };
  writeFeed(options, release, rest);
  return release;
}

/** Sends every device back to an earlier release. */
export function rollBack(bundleVersion: string, options: ReleaseOptions): Release {
  const target = readHistory(options, bundleVersion);
  const older = readReleases(options).filter((release) => release.createdAt < target.createdAt);
  // The devices to bring back run releases that came after this one.
  const bases = earlierReleases(options, bundleVersion);
  const files = target.files.map((file) => withDeltas(options.out, file, readFile(options.out, file), bases));
  const release = { ...target, files, createdAt: nextTime(options), rollout: 1 };
  writeFeed(options, release, older);
  return release;
}

/** Signs everything published so far again. Run it with the old and the new key before apps with the new key ship. */
export function resign(options: ReleaseOptions): Release[] {
  const releases = readReleases(options);
  for (const version of publishedVersions(options.out)) writeHistory(options, readHistory(options, version));
  writeReleases(options, releases);
  return releases;
}

export const decode = (entry: SignedRelease): Release => JSON.parse(Buffer.from(entry.payload, 'base64').toString('utf8')) as Release;

export function readFeed(out: string): SignedRelease[] {
  const file = join(out, FEED_FILE);
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as ReleaseFeed).releases : [];
}

// ---- Signing. What was read back from the host is signed again only if one of the keys signed it before. ----

function signed({ key }: ReleaseOptions, release: Release): SignedRelease {
  const payload = Buffer.from(JSON.stringify(release));
  return { payload: payload.toString('base64'), signatures: splitKeys(key).map((pem) => sign('sha256', payload, pem).toString('base64')) };
}

function verified({ key }: ReleaseOptions, entry: SignedRelease, name: string): Release {
  const payload = Buffer.from(entry.payload, 'base64');
  const valid = splitKeys(key).some((pem) => {
    const publicKey = createPublicKey(createPrivateKey(pem));
    return entry.signatures.some((signature) => verify('sha256', payload, publicKey, Buffer.from(signature, 'base64')));
  });
  if (!valid) throw new Error(`${name} is not signed with this key`);
  return decode(entry);
}

const readReleases = (options: ReleaseOptions): Release[] => readFeed(options.out).map((entry) => verified(options, entry, FEED_FILE));

function readHistory(options: ReleaseOptions, bundleVersion: string): Release {
  const file = historyFile(options.out, bundleVersion);
  if (!existsSync(file)) throw new Error(`${bundleVersion} was never published`);
  const release = verified(options, JSON.parse(readFileSync(file, 'utf8')) as SignedRelease, `history/${bundleVersion}.json`);
  if (release.bundleVersion !== bundleVersion) throw new Error(`history/${bundleVersion}.json holds ${release.bundleVersion}`);
  return release;
}

// ---- Files ----

function withDeltas(out: string, file: ReleaseFile, data: Buffer, bases: Release[]): ReleaseFile {
  const deltas = new Map<string, ReleaseDelta>();
  const whole = readFileSync(join(out, 'files', file.sha256)).length;
  for (const release of bases) {
    if (release.files.some((other) => other.path === file.path && other.sha256 === file.sha256)) continue;
    let best: { delta: ReleaseDelta; content: Buffer } | undefined;
    for (const other of release.files.filter(({ path }) => logicalName(path) === logicalName(file.path))) {
      const base = other.sha256.slice(0, 16);
      const content = deflateRawSync(encodeDelta(readFile(out, other), data), { level: 9 });
      if (content.length < (best?.content.length ?? whole)) best = { delta: { path: other.path, base }, content };
    }
    if (!best) continue;
    const { delta, content } = best;
    deltas.set(`${delta.path} ${delta.base}`, delta);
    writeOnce(join(out, 'deltas'), `${delta.base}-${file.sha256}`, () => content);
  }
  const { path, sha256, size } = file;
  return { path, sha256, size, ...(deltas.size > 0 && { deltas: [...deltas.values()] }) };
}

/** Vite puts a hash into the name: `assets/home-BrGhnbGr.js`. */
const logicalName = (path: string) => path.replace(/-[\w-]{8}(?=\.\w+$)/, '');

function readFile(out: string, { path, sha256 }: ReleaseFile): Buffer {
  const data = inflateRawSync(readFileSync(join(out, 'files', sha256)));
  if (hash(data) !== sha256) throw new Error(`files/${sha256} (${path}) is damaged`);
  return data;
}

function earlierReleases(options: ReleaseOptions, except: string, from: string[] = []): Release[] {
  const named = new Set(from);
  const releases = publishedVersions(options.out).filter((version) => version !== except)
    .map((version) => readHistory(options, version)).sort((a, b) => b.createdAt - a.createdAt);
  for (const version of named) if (!releases.some((release) => release.bundleVersion === version)) throw new Error(`${version} was never published`);
  return releases.filter(({ bundleVersion }, index) => index < DELTA_RELEASES || named.has(bundleVersion));
}

const hash = (data: Buffer) => createHash('sha256').update(data).digest('hex');

function writeOnce(directory: string, name: string, content: () => Buffer): void {
  mkdirSync(directory, { recursive: true });
  if (!existsSync(join(directory, name))) writeFileSync(join(directory, name), content());
}

// ---- Feed ----

function writeFeed(options: ReleaseOptions, release: Release, others: Release[]): void {
  const releases = [release];
  // An older release stays only for the devices that the newer ones leave out.
  for (const other of others) {
    const covered = releases.some((kept) => kept.rollout === 1 && compareVersions(kept.minShellVersion, other.minShellVersion) <= 0);
    if (!covered) releases.push(other);
  }
  writeHistory(options, release);
  writeReleases(options, releases);
}

/** Apps may read the feed at any moment, so it changes in one step. */
function writeReleases(options: ReleaseOptions, releases: Release[]): void {
  const file = join(options.out, FEED_FILE);
  writeFileSync(`${file}.tmp`, JSON.stringify({ releases: releases.map((release) => signed(options, release)) } satisfies ReleaseFeed));
  renameSync(`${file}.tmp`, file);
}

function writeHistory(options: ReleaseOptions, release: Release): void {
  mkdirSync(join(options.out, 'history'), { recursive: true });
  writeFileSync(historyFile(options.out, release.bundleVersion), JSON.stringify(signed(options, release)));
}

/** Shells only move to newer releases, so times never go back even when clocks do. */
function nextTime(options: ReleaseOptions): number {
  return Math.max(options.now ?? Date.now(), ...readReleases(options).map((release) => release.createdAt + 1));
}

function share(rollout: number): number {
  if (!(rollout >= 0 && rollout <= 1)) throw new Error('rollout must be between 0 and 1');
  return rollout;
}

function historyFile(out: string, bundleVersion: string): string {
  if (!/^[\w.+-]+$/.test(bundleVersion)) throw new Error(`bundleVersion "${bundleVersion}" cannot be a file name`);
  return join(out, 'history', `${bundleVersion}.json`);
}

function publishedVersions(out: string): string[] {
  const directory = join(out, 'history');
  return existsSync(directory) ? readdirSync(directory).filter((name) => name.endsWith('.json')).map((name) => name.slice(0, -'.json'.length)) : [];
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
