#!/usr/bin/env node
// Every package ships under one version. `node tools/version.mjs 0.2.0` writes it everywhere;
// without an argument the script fails if any place disagrees with android/gradle.properties.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const VERSION = String.raw`(\d+\.\d+\.\d+(?:-[\w.]+)?)`;
const at = (before) => new RegExp(`(?<=${before})${VERSION}`, 'gm');

const OWN = at('^  "version": "');
const NPM_DEPENDENCY = at(String.raw`"@mnwui/(?:bridge|react|vite|release|adapters|testing)": "\^?`);
const GRADLE_DEPENDENCY = at(':mnwui(?:-fcm)?:');
const SWIFT_DEPENDENCY = at('from: "?');

const PLACES = {
  'android/gradle.properties': [at('^VERSION_NAME=')],
  'android/mnwui/src/main/kotlin/dev/mnwui/shell/Shell.kt': [at('const val VERSION = "')],
  'ios/Sources/MNWUI/Shell/Shell.swift': [at('static let version = "')],
  'packages/bridge/package.json': [OWN],
  'packages/adapters/package.json': [OWN, NPM_DEPENDENCY],
  'packages/cli/package.json': [OWN, NPM_DEPENDENCY],
  'packages/codegen/package.json': [OWN],
  'packages/extras/package.json': [OWN, NPM_DEPENDENCY],
  'packages/react/package.json': [OWN, NPM_DEPENDENCY],
  'packages/release/package.json': [OWN, NPM_DEPENDENCY],
  'packages/testing/package.json': [OWN, NPM_DEPENDENCY],
  'packages/vite/package.json': [OWN, NPM_DEPENDENCY],
  'examples/starter/web/package.json': [NPM_DEPENDENCY],
  'examples/starter/android/app/build.gradle.kts': [GRADLE_DEPENDENCY],
  'examples/starter/ios/project.yml': [SWIFT_DEPENDENCY],
  'docs/getting-started.md': [GRADLE_DEPENDENCY],
};

const next = process.argv[2];
if (next && !new RegExp(`^${VERSION}$`).test(next)) throw new Error(`${next} is not a version`);
const current = readFileSync(join(root, 'android/gradle.properties'), 'utf8').match(/^VERSION_NAME=(.+)$/m)[1];

let wrong = 0;
for (const [file, patterns] of Object.entries(PLACES)) {
  let text = readFileSync(join(root, file), 'utf8');
  for (const pattern of patterns) {
    const found = text.match(pattern) ?? [];
    if (found.length === 0) throw new Error(`${file} has no version to match ${pattern}`);
    if (!next) for (const version of found) if (version !== current) { wrong++; console.error(`${file}: ${version}, expected ${current}`); }
    if (next) text = text.replace(pattern, next);
  }
  if (next) writeFileSync(join(root, file), text);
}
if (next) execFileSync('npm', ['install', '--package-lock-only', '--ignore-scripts'], { cwd: root, stdio: 'inherit' });
console.log(next ?? current);
process.exitCode = wrong ? 1 : 0;
