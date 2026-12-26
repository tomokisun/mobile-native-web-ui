import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** Writes the files, or with `check` only reports whether all of them are up to date. */
export function writeOutputs(outputs: Record<string, string>, check: boolean): boolean {
  let fresh = true;
  for (const [path, content] of Object.entries(outputs)) {
    if (!check) {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, content);
      console.log(path);
      continue;
    }
    let current = '';
    try { current = readFileSync(path, 'utf8'); } catch { /* missing counts as stale */ }
    if (current !== content) { fresh = false; console.error(`stale: ${path}`); }
  }
  return fresh;
}
