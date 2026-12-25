#!/usr/bin/env node
// Checks test results against docs/verification.md: every item marked 自動 for a platform
// needs at least one test carrying its ID, and all of those tests must pass.
//
//   node coverage.mjs <ios|android|web> <results>...
//
// Results are JUnit XML files, or the JSON from `xcrun xcresulttool get test-results tests`.
import { readFileSync, appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const TABLE = fileURLToPath(new URL('../../docs/verification.md', import.meta.url));
const COLUMNS = { ios: 'iOS', android: 'Android', web: 'ブラウザ' };

/** Items a platform must verify automatically, in document order. */
export function requiredItems(markdown, platform) {
  const items = [];
  let header = [];
  for (const line of markdown.split('\n')) {
    if (!line.startsWith('|')) { header = []; continue; }
    const cells = line.split('|').slice(1, -1).map((c) => c.trim());
    if (header.length === 0) { header = cells; continue; }
    if (!/^[A-Z0-9]+\d{2}$/.test(cells[0])) continue;
    const column = header.indexOf(COLUMNS[platform]);
    if (column > 0 && cells[column] === '自動') items.push({ id: cells[0], title: cells[1] });
  }
  return items;
}

/** @returns {{ name: string, outcome: 'passed' | 'failed' | 'skipped' }[]} */
export function parseResults(text) {
  return text.trimStart().startsWith('{') ? parseXcresult(JSON.parse(text)) : parseJUnit(text);
}

function parseXcresult(json) {
  const tests = [];
  const visit = (node) => {
    if (node.nodeType === 'Test Case') {
      const outcome = { Passed: 'passed', Skipped: 'skipped' }[node.result] ?? 'failed';
      tests.push({ name: node.name, outcome });
    } else {
      node.children?.forEach(visit);
    }
  };
  json.testNodes.forEach(visit);
  return tests;
}

function parseJUnit(xml) {
  return [...xml.matchAll(/<testcase\b([^>]*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g)].map(([, attributes, body = '']) => ({
    name: attributes.match(/(?:^|\s)name="([^"]*)"/)?.[1] ?? '',
    outcome: /<(failure|error)\b/.test(body) ? 'failed' : /<skipped\b/.test(body) ? 'skipped' : 'passed',
  }));
}

/** Pairs each item with its tests. IDs match whole, so A11Y01 never matches NAV01. */
export function evaluate(items, tests) {
  const idsIn = (name) => name.match(/(?:A11Y|[A-Z]{3})\d{2}/g) ?? [];
  return items.map((item) => {
    const own = tests.filter((t) => idsIn(t.name).includes(item.id));
    const status = own.length === 0 ? 'missing'
      : own.some((t) => t.outcome === 'failed') ? 'failed'
      : own.some((t) => t.outcome === 'skipped') ? 'skipped'
      : 'passed';
    return { ...item, status };
  });
}

const LABEL = { passed: '合格', failed: '失敗', skipped: 'スキップ', missing: 'テストなし' };

export function report(platform, rows) {
  const passed = rows.filter((r) => r.status === 'passed').length;
  const rest = rows.filter((r) => r.status !== 'passed');
  const lines = [`## ${COLUMNS[platform]}: ${passed} / ${rows.length} 項目が合格`, ''];
  if (rest.length > 0) {
    lines.push('| ID | 確かめること | 結果 |', '|---|---|---|');
    rest.forEach((r) => lines.push(`| ${r.id} | ${r.title} | ${LABEL[r.status]} |`));
    lines.push('');
  }
  return lines.join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [platform, ...files] = process.argv.slice(2);
  if (!(platform in COLUMNS)) {
    console.error('usage: coverage.mjs <ios|android|web> <results>...');
    process.exit(2);
  }
  const rows = evaluate(
    requiredItems(readFileSync(TABLE, 'utf8'), platform),
    files.flatMap((f) => parseResults(readFileSync(f, 'utf8'))),
  );
  const text = report(platform, rows);
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
  process.exit(rows.length > 0 && rows.every((r) => r.status === 'passed') ? 0 : 1);
}
