#!/usr/bin/env node
// Keeps the guides true: code under `<!-- path -->` must be in that file as it stands, links
// must lead somewhere, and docs/public-api.md must name everything the SDK exports.
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { read, root, SITE, slug } from './docs.mjs';

const problems = [];

const anchors = (path) => new Set([...read(path).matchAll(/^#+ (.+)$/gm)].map(([, heading]) => slug(heading)));

const onSite = SITE.flatMap(({ docs }) => docs);
for (const file of readdirSync(join(root, 'docs/guides'))) {
  if (!onSite.includes(`docs/guides/${file}`)) problems.push(`docs/guides/${file} is missing from SITE in tools/docs.mjs`);
}

for (const doc of ['README.md', ...onSite, 'docs/releasing.md']) {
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

/** The members of an interface or object literal that starts with `head`. */
const members = (path, head) => {
  const body = read(path).split(`${head} {\n`)[1]?.split(/\n}/)[0];
  if (body === undefined) throw new Error(`${path} has no "${head}"`);
  return [...body.matchAll(/^  (\w+)\??[:(<,]/gm)].map(([, name]) => name);
};
const used = [
  ...['ScreenOptions', 'BarButton', 'MenuItem'].flatMap((name) => members('packages/bridge/src/contract.ts', `export interface ${name}`)),
  ...['Navigation', 'ScreenLifecycle'].flatMap((name) => members('packages/react/src/hooks.ts', `export interface ${name}`)),
  ...members('packages/react/src/native.ts', 'const api ='),
  ...members('packages/vite/src/index.ts', 'export interface MnwuiOptions'),
];
for (const name of new Set([...exported, ...swift, ...kotlin, ...used])) {
  if (!new RegExp(`\\b${name}\\b`).test(reference)) problems.push(`docs/public-api.md does not mention ${name}`);
}

if (problems.length) {
  console.error(problems.join('\n'));
  process.exitCode = 1;
}
