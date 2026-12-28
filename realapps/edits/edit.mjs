import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2];

/** Replaces text in a file of the app, and fails when the app no longer has it. */
export function edit(file, ...changes) {
  let text = readFileSync(join(root, file), 'utf8');
  for (const [from, to] of changes) {
    if (from instanceof RegExp ? !from.test(text) : !text.includes(from)) throw new Error(`${file} has no ${from}`);
    text = from instanceof RegExp ? text.replace(from, to) : text.replaceAll(from, to);
  }
  writeFileSync(join(root, file), text);
}

export const write = (file, text) => writeFileSync(join(root, file), text);
