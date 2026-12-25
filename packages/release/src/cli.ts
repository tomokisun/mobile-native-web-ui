#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { generateKeys, publicKeyOf, publish, rollBack, setRollout } from './index.ts';

const USAGE = `mnwui-release keygen --key release-key.pem
mnwui-release publish <dist> --out <dir> [--key <file>] [--rollout 0.1]
mnwui-release rollout <0-1> --out <dir> [--key <file>]
mnwui-release rollback <bundleVersion> --out <dir> [--key <file>]

Without --key, the private key is read from MNWUI_RELEASE_KEY.`;

function main(): void {
  const { positionals: [command, target], values } = parseArgs({
    allowPositionals: true,
    options: { out: { type: 'string' }, key: { type: 'string' }, rollout: { type: 'string' } },
  });

  if (command === 'keygen' && values.key) {
    if (existsSync(values.key)) throw new Error(`${values.key} already exists`);
    const { privateKey, publicKey } = generateKeys();
    writeFileSync(values.key, privateKey, { mode: 0o600 });
    console.log(publicKey);
    return;
  }
  if (!command || !target || !values.out || !['publish', 'rollout', 'rollback'].includes(command)) throw new Error(USAGE);

  const key = values.key ? readFileSync(values.key, 'utf8') : process.env.MNWUI_RELEASE_KEY;
  if (!key) throw new Error('pass --key or set MNWUI_RELEASE_KEY');
  const options = { out: values.out, key };
  const release =
    command === 'publish' ? publish(target, { ...options, rollout: values.rollout === undefined ? 1 : Number(values.rollout) })
    : command === 'rollout' ? setRollout(Number(target), options)
    : rollBack(target, options);
  console.log(`${release.bundleVersion} to ${release.rollout * 100}% (${release.files.length} files, key ${publicKeyOf(key).slice(-12)})`);
}

try {
  main();
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
