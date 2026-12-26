import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { start } from './server.mjs';
import { percentile } from './summary.mjs';
import { symbolicate } from './symbolicate.mjs';

// What both shells send, as their own tests check.
const sent = JSON.parse(readFileSync(new URL('../../packages/bridge/fixtures/telemetry.json', import.meta.url), 'utf8'));

test('shows what the shells send', async () => {
  const server = await start(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (signal, body) => fetch(`${base}/v1/${signal}`, { method: 'POST', body }).then(({ status }) => status);
  try {
    assert.match(await (await fetch(base)).text(), /予備のヒット率<\/h2><p>–/);
    for (let device = 0; device < 2; device++) {
      assert.equal(await post('metrics', JSON.stringify(sent.metrics)), 200);
      assert.equal(await post('logs', JSON.stringify(sent.logs)), 200);
    }
    assert.equal(await post('metrics', 'nonsense'), 400);
    const page = await (await fetch(base)).text();
    assert.match(page, /予備のヒット率<\/h2><p>67<small>/);
    assert.match(page, /JSのエラー<\/h2><p>8</);
    assert.match(page, /WebViewの終了<\/h2><p>2</);
    assert.match(page, /更新の失敗率<\/h2><p>50</);
    assert.match(page, /\/users\/:id/);
    assert.match(page, /Object\.load \(assets\/users-3f\.js:1:234\)/);
    assert.doesNotMatch(await (await fetch(`${base}/?os=%3Cscript%3E`)).text(), /<script>/);
  } finally {
    server.close();
  }
});

test('reads percentiles off the buckets', () => {
  const histogram = { bounds: [10, 20, 50], buckets: [0, 10, 0, 10], max: 90 };
  assert.equal(percentile(histogram, 0.25), 15);
  assert.equal(percentile(histogram, 0.5), 20);
  assert.equal(percentile(histogram, 1), 90);
  assert.equal(percentile({ bounds: [10], buckets: [0, 0], max: 0 }, 0.5), undefined);
});

test('finds the source of a minified line', () => {
  const maps = mkdtempSync(join(tmpdir(), 'maps-'));
  // Column 4 of the first line is column 2 of line 3 of the source.
  writeFileSync(join(maps, 'a-1f.js.map'), JSON.stringify({ version: 3, sources: ['../../src/cart.ts'], names: [], mappings: 'IAEE' }));
  assert.equal(symbolicate('n (assets/a-1f.js:1:6)\n? (assets/b.js:1:1)', maps), 'n (src/cart.ts:3:3)\n? (assets/b.js:1:1)');
});
