#!/usr/bin/env node
// Turns a stack from telemetry back into source lines: node symbolicate.mjs <directory with .map files> < stack.txt
import { readFileSync, readdirSync } from 'node:fs';
import { SourceMap } from 'node:module';
import { basename, join } from 'node:path';

export function symbolicate(stack, directory) {
  const files = new Map(readdirSync(directory, { recursive: true }).map((path) => [basename(path), join(directory, path)]));
  const maps = new Map();
  return stack.replace(/^(.*) \((\S+):(\d+):(\d+)\)$/gm, (line, name, file, row, column) => {
    const path = files.get(`${basename(file)}.map`);
    if (!path) return line;
    if (!maps.has(path)) maps.set(path, new SourceMap(JSON.parse(readFileSync(path, 'utf8'))));
    const found = maps.get(path).findEntry(row - 1, column - 1);
    if (!found.originalSource) return line;
    return `${found.name ?? name} (${found.originalSource.replace(/^(\.\.\/)+/, '')}:${found.originalLine + 1}:${found.originalColumn + 1})`;
  });
}

if (import.meta.main) {
  const directory = process.argv[2];
  if (!directory) {
    console.error('usage: symbolicate.mjs <directory with .map files> < stack.txt');
    process.exit(1);
  }
  process.stdout.write(symbolicate(readFileSync(0, 'utf8'), directory));
}
