#!/usr/bin/env node
// Writes everything an app can use of the SDK into api/, one file for each package. CI fails when
// the files do not match the code, so no change of the public API goes unseen: `npm run api`
// updates them, and the diff is part of the review.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { kotlin, swift } from './api/native.mjs';
import { exportsOf, usedBy } from './api/web.mjs';

const root = join(import.meta.dirname, '..');
const read = (path) => readFileSync(join(root, path), 'utf8');
const problems = [];
const outputs = new Map();
const note = (source) => `// The public API of ${source}. Written by \`npm run api\`; do not edit.\n`;

// ---- npm ----

const declarations = mkdtempSync(join(tmpdir(), 'mnwui-api-'));
try {
  execFileSync(join(root, 'node_modules/.bin/tsc'), ['-p', 'packages/tsconfig.build.json', '--emitDeclarationOnly', '--outDir', declarations], { cwd: root, stdio: 'inherit' });
  for (const name of readdirSync(join(root, 'packages'))) {
    let manifest;
    try { manifest = JSON.parse(read(`packages/${name}/package.json`)); } catch { continue; }
    if (Object.keys(manifest.exports ?? {}).length === 0) continue;
    let text = note(manifest.name);
    const entries = Object.entries(manifest.exports);
    const exported = new Map(entries.filter(([, path]) => !path.endsWith('.d.ts'))
      .map(([key, path]) => [key, exportsOf(join(declarations, name, path.replace(/\.tsx?$/, '.d.ts')))]));
    const importable = new Set([...exported.values()].flatMap((names) => [...names.keys()]));
    const print = (names) => [...names].sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, { code }]) => {
      const same = name === 'default' && [...names].find(([other, value]) => other !== name && value.code === code);
      return same ? `export { ${same[0]} as default };` : code;
    }).join('\n');
    for (const [key, path] of entries) {
      text += `\n// ---- ${join(manifest.name, key)} ----\n\n`;
      const { hidden, missing } = exported.has(key) ? usedBy(exported.get(key), importable) : {};
      const whole = exported.has(key) && entries.map(([other]) => other)
        .find((other) => other !== key && exported.has(other) && exported.get(other).size > exported.get(key).size
          && [...exported.get(key)].every(([name, { code }]) => exported.get(other).get(name)?.code === code));
      if (whole) { text += `// Part of ${join(manifest.name, whole)}\n`; continue; }
      if (!exported.has(key)) { text += read(`packages/${name}/${path}`); continue; }
      text += `${print(exported.get(key))}\n`;
      if (hidden.size) text += `\n// Not exported, but part of the above\n${print(hidden)}\n`;
      for (const [type, users] of missing) problems.push(`${join(manifest.name, key)}: export the type ${type}, which ${[...new Set(users)].join(', ')} uses`);
    }
    outputs.set(`${name}.d.ts`, text);
  }
} finally {
  rmSync(declarations, { recursive: true });
}

// ---- Swift and Kotlin. What `npm run generate` writes follows contract.ts, which is in bridge.d.ts. ----

const files = (directory, extension) => readdirSync(join(root, directory), { recursive: true, encoding: 'utf8' })
  .filter((path) => path.endsWith(extension) && !/(^|\/)Contract\.\w+$/.test(path)).sort().map((path) => `${directory}/${path}`);

/** Long lists of parameters go on lines of their own, so that a change shows as one line. */
function broken({ depth, code }) {
  const indent = '  '.repeat(depth);
  const open = code.indexOf('(', code.search(/\b(class|init|func|fun)\b/));
  if (indent.length + code.length <= 140 || open < 0) return indent + code;
  const parts = [];
  let level = 0;
  let from = open + 1;
  let i = open;
  for (; i < code.length; i++) {
    if ('([{<'.includes(code[i])) level++;
    else if (')]}'.includes(code[i]) || (code[i] === '>' && code[i - 1] !== '-')) { if (--level === 0) break; }
    else if (code[i] === ',' && level === 1) { parts.push(code.slice(from, i)); from = i + 1; }
  }
  parts.push(code.slice(from, i));
  return `${indent}${code.slice(0, open + 1)}\n${parts.map((part) => `${indent}  ${part.trim()},\n`).join('')}${indent}${code.slice(i)}`;
}

function list(name, title, paths, parse) {
  let text = note(title);
  for (const path of paths) {
    const lines = parse(read(path));
    for (const { code, untyped } of lines) if (untyped) problems.push(`${path}: write down the type of \`${code}\``);
    if (lines.length) text += `\n// ${path}\n${lines.map(broken).join('\n')}\n`;
  }
  outputs.set(name, text);
}

list('ios.swift', 'the Swift package MNWUI', files('ios/Sources', '.swift'), swift);
const published = (module) => { try { return read(`android/${module}/build.gradle.kts`).includes('com.vanniktech.maven.publish'); } catch { return false; } };
for (const module of readdirSync(join(root, 'android')).filter(published)) {
  list(`android-${module}.kt`, `the Gradle module :${module}`, files(`android/${module}/src/main`, '.kt'), kotlin);
}

// ---- Compare or write ----

const directory = join(root, 'api');
mkdirSync(directory, { recursive: true });
const known = readdirSync(directory);
if (process.argv.includes('--check')) {
  for (const name of new Set([...outputs.keys(), ...known])) {
    const before = known.includes(name) ? read(`api/${name}`) : '';
    const after = outputs.get(name) ?? '';
    if (before === after) continue;
    problems.push(`api/${name} does not match the code. If the change is meant, run \`npm run api\` and commit it:\n${changes(before, after)}`);
  }
} else {
  for (const name of known) if (!outputs.has(name)) rmSync(join(directory, name));
  for (const [name, text] of outputs) writeFileSync(join(directory, name), text);
}

function changes(before, after) {
  const [a, b] = [before, after].map((text) => text.split('\n'));
  const lines = [...a.filter((line) => !b.includes(line)).map((line) => `- ${line}`), ...b.filter((line) => !a.includes(line)).map((line) => `+ ${line}`)];
  return lines.length ? lines.slice(0, 40).join('\n') : '  (the order of the lines)';
}

if (problems.length) {
  console.error(problems.join('\n'));
  process.exitCode = 1;
}
