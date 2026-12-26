#!/usr/bin/env node
// Keeps the guides true: code under `<!-- path -->` must be in that file as it stands, links
// must lead somewhere, and docs/public-api.md must name everything the SDK exports.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const root = join(import.meta.dirname, '..');
const read = (path) => readFileSync(join(root, path), 'utf8');
const problems = [];

const slug = (heading) => heading.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/ /g, '-');
const anchors = (path) => new Set([...read(path).matchAll(/^#+ (.+)$/gm)].map(([, heading]) => slug(heading)));

for (const doc of ['README.md', 'docs/getting-started.md', 'docs/compatibility.md', 'docs/native-modules.md', 'docs/public-api.md', 'docs/releasing.md']) {
  const text = read(doc);
  for (const [, path, code] of text.matchAll(/<!-- (\S+) -->\n```\w*\n([\s\S]*?)```/g)) {
    if (!read(path).includes(code)) problems.push(`${doc}: a snippet differs from ${path}:\n${code.split('\n').slice(0, 3).join('\n')}`);
  }
  for (const [, link] of text.matchAll(/\]\((?!https?:)([^)]+)\)/g)) {
    const [path, anchor] = link.split('#');
    const target = path ? join(dirname(doc), path) : doc;
    if (!existsSync(join(root, target))) problems.push(`${doc}: ${link} does not exist`);
    else if (anchor && !anchors(target).has(decodeURIComponent(anchor))) problems.push(`${doc}: ${link} has no such heading`);
  }
}

const reference = read('docs/public-api.md');
const exported = [...read('packages/react/src/index.ts').matchAll(/export \{([\s\S]*?)\}/g)]
  .flatMap(([, names]) => names.split(',').map((name) => name.trim()).filter((name) => name && !name.startsWith('type ')));
const swift = [...read('ios/Sources/MNWUI/Shell/ShellConfiguration.swift').split('public struct ShellConfiguration')[1].matchAll(/public var (\w+)/g)].map(([, name]) => name);
const kotlin = [...read('android/mnwui/src/main/kotlin/dev/mnwui/shell/ShellConfiguration.kt').split('class ShellConfiguration(')[1].matchAll(/val (\w+)/g)].map(([, name]) => name);
for (const name of new Set([...exported, ...swift, ...kotlin])) {
  if (!new RegExp(`\\b${name}\\b`).test(reference)) problems.push(`docs/public-api.md does not mention ${name}`);
}

if (problems.length) {
  console.error(problems.join('\n'));
  process.exitCode = 1;
}
