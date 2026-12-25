import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { evaluate, parseResults, requiredItems } from './coverage.mjs';

const table = readFileSync(new URL('../../docs/verification.md', import.meta.url), 'utf8');

test('reads the items each platform must automate from the real table', () => {
  const ids = (p) => requiredItems(table, p).map((i) => i.id);
  assert.ok(ids('ios').includes('KEY03') && !ids('android').includes('KEY03'));
  assert.ok(ids('android').includes('NAV20') && !ids('ios').includes('NAV20'));
  assert.ok(ids('ios').includes('A11Y01'));
  assert.deepEqual(ids('web'), ['DEV01', 'DEV02', 'DEV03']);
  assert.ok(!ids('ios').some((id) => id.startsWith('DVC')));
  for (const p of ['ios', 'android']) assert.equal(new Set(ids(p)).size, ids(p).length);
});

test('parses JUnit outcomes', () => {
  const xml = `<testsuite><testcase name="NAV01_push" classname="NAV09"/>
    <testcase classname="T" name="NAV02_slow"><failure>x</failure></testcase>
    <testcase name="NAV03_back" classname="T"><skipped/></testcase></testsuite>`;
  assert.deepEqual(parseResults(xml), [
    { name: 'NAV01_push', outcome: 'passed' },
    { name: 'NAV02_slow', outcome: 'failed' },
    { name: 'NAV03_back', outcome: 'skipped' },
  ]);
});

test('parses xcresult test cases and treats unknown results as failures', () => {
  const json = { testNodes: [{ nodeType: 'Test Plan', children: [{ nodeType: 'Test Suite', children: [
    { nodeType: 'Test Case', name: 'testNAV01_push()', result: 'Passed' },
    { nodeType: 'Test Case', name: 'testNAV02_slow()', result: 'Expected Failure' },
  ] }] }] };
  assert.deepEqual(parseResults(JSON.stringify(json)).map((t) => t.outcome), ['passed', 'failed']);
});

test('flags missing items, and fails an item when any of its tests fails', () => {
  const items = ['NAV01', 'NAV02', 'A11Y01'].map((id) => ({ id, title: id }));
  const rows = evaluate(items, [
    { name: 'testNAV01_a', outcome: 'passed' },
    { name: 'testNAV01_b', outcome: 'failed' },
    { name: 'testA11Y01_roles', outcome: 'passed' },
  ]);
  assert.deepEqual(rows.map((r) => r.status), ['failed', 'missing', 'passed']);
});
