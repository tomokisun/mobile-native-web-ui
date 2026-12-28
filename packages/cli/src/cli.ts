#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { addMobile } from './add.ts';
import { checkProject, formatReport } from './check.ts';
import { defaultNames } from './native.ts';
import { newApp } from './new.ts';
import { checkStore, formatStoreReport } from './store.ts';

const USAGE = `使い方
  mnwui new <フォルダ>    Web、iOS、Androidのそろった新しいアプリを作る
  mnwui add [フォルダ]    既存のReactアプリに mobile フォルダを足し、同じコードをアプリにする
  mnwui check [フォルダ]  アプリの中では動かない書き方を探す
  mnwui store [フォルダ]  App StoreとGoogle Playに出す前に、設定を点検する

new と add の設定
  --title <名前>  アイコンの下に出る名前
  --id <ID>       iOSのBundle IDとAndroidのapplicationId(例: com.example.shop)`;

const NATIVE = (dir: string) => `iOS      cd ${dir}/ios && xcodegen && open *.xcodeproj
Android  Android Studioで ${dir}/android を開く`;

function main(): void {
  const { values, positionals: [command, folder] } = parseArgs({
    allowPositionals: true, options: { title: { type: 'string' }, id: { type: 'string' }, help: { type: 'boolean', short: 'h' } },
  });
  const names = { ...(values.title && { title: values.title }), ...(values.id && { id: values.id }) };
  const root = resolve(folder ?? '.');
  const show = (dir: string) => { const path = relative(process.cwd(), dir) || '.'; return path.startsWith('..') ? dir : path; };

  if (values.help || !command) { console.log(USAGE); return; }
  if (command === 'new') {
    if (!folder) throw new Error('フォルダの名前を指定してください。例: mnwui new my-app');
    const dir = show(newApp(folder, names));
    console.log(`${dir} を作りました。\nアプリのIDは ${names.id ?? defaultNames(basename(root)).id} です。変えるときは、消してから --id を付けて作り直します。\n\nWeb      cd ${dir}/web && npm install && npm run dev\n${NATIVE(dir)}\n\niOSとAndroidを動かす前に、web で npm run build を実行します。`);
  } else if (command === 'add') {
    const { version } = JSON.parse(readFileSync(join(import.meta.dirname, '../package.json'), 'utf8')) as { version: string };
    const { dir, notes } = addMobile(root, version, names);
    console.log(`${show(dir)} を作りました。元のコードは変えていません。\n\nWeb      cd ${show(dir)}/web && npm install && npm run dev\n${NATIVE(show(dir))}\n\niOSとAndroidを動かす前に、${show(dir)}/web で npm run build を実行します。\n`);
    if (notes.length > 0) console.log(`続きの作業\n${notes.map((note) => `- ${note}`).join('\n')}\n`);
    console.log(formatReport(checkProject(root)));
  } else if (command === 'check') {
    const report = checkProject(root);
    console.log(formatReport(report));
    if (report.findings.some((finding) => finding.severity === 'error')) process.exitCode = 1;
  } else if (command === 'store') {
    const findings = checkStore(root);
    console.log(formatStoreReport(findings));
    if (findings.some((finding) => finding.severity === 'error')) process.exitCode = 1;
  } else {
    throw new Error(`「${command}」というコマンドはありません\n\n${USAGE}`);
  }
}

try { main(); } catch (error) {
  const { code, message } = error as NodeJS.ErrnoException;
  const option = code === 'ERR_PARSE_ARGS_UNKNOWN_OPTION' && /'([^']+)'/.exec(message)?.[1];
  console.error(option ? `「${option}」という設定はありません\n\n${USAGE}` : error instanceof Error ? message : error);
  process.exitCode = 1;
}
