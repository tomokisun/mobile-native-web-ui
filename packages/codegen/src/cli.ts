#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { parseArgs } from 'node:util';
import { generateExtension } from './index.ts';
import { writeOutputs } from './output.ts';

const USAGE = `使い方: mnwui-codegen <契約のファイル.ts> [--swift <出力先.swift>] [--kotlin <出力先.kt> --package <Kotlinのパッケージ>] [--check]

  --check  書き出さず、生成済みのファイルが古ければ失敗する`;

try {
  const { values, positionals: [input] } = parseArgs({
    allowPositionals: true,
    options: { swift: { type: 'string' }, kotlin: { type: 'string' }, package: { type: 'string' }, check: { type: 'boolean' } },
  });
  if (!input || !(values.swift || values.kotlin) || (values.kotlin && !values.package)) throw new Error(USAGE);
  const { swift, kotlin } = generateExtension({ fileName: basename(input), source: readFileSync(input, 'utf8'), kotlinPackage: values.package });
  const outputs = { ...(values.swift && { [values.swift]: swift }), ...(values.kotlin && kotlin && { [values.kotlin]: kotlin }) };
  if (!writeOutputs(outputs, values.check ?? false)) process.exitCode = 1;
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
