#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import type { Release } from '@mnwui/bridge/contract';
import { decode, generateKeys, publicKeyOf, publish, readFeed, resign, rollBack, setRollout, splitKeys } from './index.ts';

const USAGE = `mnwui-release keygen --key release-key.pem
mnwui-release publish <dist> --out <dir> [--key <file>] [--rollout 0.1] [--from <bundleVersion>]
mnwui-release rollout <0-1> --out <dir> [--key <file>]
mnwui-release rollback <bundleVersion> --out <dir> [--key <file>]
mnwui-release resign --out <dir> [--key <file>]
mnwui-release status --out <dir>

--key can be repeated: apps with any of the keys take the release.
Without --key, the private keys are read from MNWUI_RELEASE_KEY.`;

const describe = ({ bundleVersion, rollout, minShellVersion, files }: Release) =>
  `${bundleVersion} to ${+(rollout * 100).toFixed(2)}% (${files.length} files, shell ${minShellVersion} or later)`;

function main(): void {
  const { positionals: [command, target], values } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: 'string' }, key: { type: 'string', multiple: true }, rollout: { type: 'string' }, from: { type: 'string', multiple: true },
    },
  });
  const { out } = values;

  if (command === 'keygen' && values.key?.length === 1) {
    const file = values.key[0]!;
    if (existsSync(file)) throw new Error(`${file} already exists`);
    const { privateKey, publicKey } = generateKeys();
    writeFileSync(file, privateKey, { mode: 0o600 });
    console.log(publicKey);
    return;
  }
  if (command === 'status' && out) {
    for (const entry of readFeed(out)) console.log(describe(decode(entry)));
    return;
  }

  const options = () => {
    const key = values.key ? values.key.map((file) => readFileSync(file, 'utf8')).join('\n') : process.env.MNWUI_RELEASE_KEY;
    if (!key) throw new Error('pass --key or set MNWUI_RELEASE_KEY');
    return { out: out!, key };
  };
  const run = (): Release[] | undefined => {
    if (!out) return undefined;
    if (command === 'resign') return resign(options());
    if (!target) return undefined;
    if (command === 'publish') return [publish(target, { ...options(), from: values.from, rollout: values.rollout === undefined ? 1 : Number(values.rollout) })];
    if (command === 'rollout') return [setRollout(Number(target), options())];
    if (command === 'rollback') return [rollBack(target, options())];
    return undefined;
  };
  const releases = run();
  if (!releases) throw new Error(USAGE);
  for (const release of releases) console.log(describe(release));
  console.log(`signed for ${splitKeys(options().key).map((key) => `…${publicKeyOf(key).slice(-12)}`).join(', ')}`);
}

try {
  main();
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
