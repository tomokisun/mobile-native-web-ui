import { readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { builtinModules } from 'node:module';
import { ENTRIES, dependenciesOf, readPackage, sourceFiles } from './project.ts';

const IMPORT = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)(['"])([^'"\n]+)\1/g;
const EXTENSION = /\.[cm]?[jt]sx?$/;
/** Next.js opens these by their name. */
const NEXT_ROOT = /^(src\/)?(app\/(.*\/)?(page|layout|template|error|loading|not-found)|pages\/(?!api\/).*)\.[jt]sx?$/;

/**
 * The source files that end up in the app: those its entry imports, directly or not. Servers, scripts
 * and tests in the same folder do not count. Without an entry it is every file.
 */
export function appFiles(root: string): string[] {
  const files = sourceFiles(root);
  const dependencies = dependenciesOf(readPackage(root));
  const entries = dependencies.next ? files.filter((file) => NEXT_ROOT.test(file)) : files.filter((file) => ENTRIES.includes(file)).slice(0, 1);
  if (entries.length === 0) return files;
  const byPath = new Map<string, string>();
  for (const file of files) {
    const path = file.replace(EXTENSION, '');
    byPath.set(path, file);
    if (path.endsWith('/index')) byPath.set(path.slice(0, -'/index'.length), file);
  }
  const isPackage = (source: string) => {
    const name = source.split('/').slice(0, source.startsWith('@') ? 2 : 1).join('/');
    return name in dependencies || source.startsWith('node:') || builtinModules.includes(name);
  };

  const resolve = (source: string, from: string): string[] => {
    const path = source.split('?')[0].replace(EXTENSION, '');
    if (path.startsWith('.')) return [byPath.get(posix.join(posix.dirname(from), path)) ?? ''];
    if (isPackage(source)) return [];
    // An alias like `@/cart` or `components/Button`. What it stands for is in one of several configs,
    // so this takes every file whose path ends with what follows.
    const rest = byPath.has(path) || byPath.has(`src/${path}`) ? path : path.split('/').slice(1).join('/');
    return rest ? [...byPath].filter(([known]) => known === rest || known.endsWith(`/${rest}`)).map(([, file]) => file) : [];
  };

  const found = new Set<string>();
  const queue = [...entries];
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (!file || found.has(file)) continue;
    found.add(file);
    const code = readFileSync(join(root, file), 'utf8');
    for (const [, , source] of code.matchAll(IMPORT)) queue.push(...resolve(source, file));
    // Routes that Vite collects by their name.
    if (code.includes('import.meta.glob')) return files;
  }
  return [...found].sort();
}
