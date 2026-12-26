import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

export interface PackageJson {
  name?: string;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  [key: string]: unknown;
}

/** Where web apps call `createRoot`. */
export const ENTRIES = ['src/main.tsx', 'src/main.jsx', 'src/index.tsx', 'src/index.jsx', 'src/index.js', 'src/main.ts', 'src/main.js'];

const SKIPPED = new Set(['node_modules', 'dist', 'build', 'out', 'coverage', 'public', 'ios', 'android', 'mobile']);

/** Source files of a web app, without tests, stories and config files. */
export function sourceFiles(root: string): string[] {
  const files: string[] = [];
  const visit = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.') || SKIPPED.has(entry.name)) continue;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (/\.[cm]?[jt]sx?$/.test(entry.name) && !/\.(d|test|spec|stories|config)\.|^setupTests\.|^service-?worker/i.test(entry.name)) files.push(path);
    }
  };
  visit(root);
  return files.map((file) => relative(root, file)).sort();
}

export function readPackage(root: string): PackageJson {
  const path = join(root, 'package.json');
  if (!existsSync(path)) throw new Error(`${root} に package.json がありません。Reactアプリのフォルダを指定してください`);
  return JSON.parse(readFileSync(path, 'utf8')) as PackageJson;
}

export const dependenciesOf = (json: PackageJson): Record<string, string> => ({ ...json.devDependencies, ...json.dependencies });

/** Can the range be met by a version of this major that has at least this minor? */
export const allowsMinor = (range: string, major: number, minor: number): boolean => {
  const [, prefix, foundMajor, foundMinor] = /^\s*([\^~>=]*)\s*v?(\d+)(?:\.(\d+))?/.exec(range) ?? [];
  if (Number(foundMajor) !== major || foundMinor === undefined || Number(foundMinor) >= minor) return true;
  return prefix === '^' || prefix.startsWith('>');
};

/** The lowest major a range allows: `^18.2.0`, `~18.3`, `18.x`, `>=18 <20`. */
export const majorOf = (range: string | undefined): number | undefined => {
  const found = /(\d+)/.exec(range ?? '');
  return found ? Number(found[1]) : undefined;
};
