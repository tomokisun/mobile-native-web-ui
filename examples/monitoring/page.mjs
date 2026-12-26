// The dashboard as one HTML string. Values come from the network, so everything is escaped.

const escape = (value) => String(value).replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
const ms = (value) => (value === undefined ? '–' : value >= 10_000 ? `${Math.round(value / 1000)}<small>秒</small>` : `${Math.round(value).toLocaleString()}<small>ms</small>`);
const percent = (value) => (value === undefined ? '–' : `${(value * 100).toFixed(value > 0 && value < 0.1 ? 1 : 0)}<small>%</small>`);
const number = (value) => value.toLocaleString();

const tile = (label, value) => `<div class="tile"><h2>${label}</h2><p>${value}</p></div>`;
const table = (heads, rows) => `<div class="scroll"><table><thead><tr>${heads.map((head) => `<th>${head}</th>`).join('')}</tr></thead><tbody>${
  rows.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

function histogram({ buckets, bounds }) {
  const last = buckets.findLastIndex((count) => count > 0);
  const first = buckets.findIndex((count) => count > 0);
  const shown = buckets.slice(first, last + 1);
  const total = shown.reduce((a, b) => a + b, 0);
  return `<div class="bars">${shown.map((count, i) => {
    const index = first + i;
    const range = index < bounds.length ? `${bounds[index - 1] ?? 0}〜${bounds[index]}ms` : `${bounds.at(-1)}ms〜`;
    return `<div class="bar" tabindex="0" data-tip="${range}: ${number(count)}回 (${((count / total) * 100).toFixed(1)}%)"><i style="height:${(count / Math.max(...shown)) * 100}%"></i><span>${
      index < bounds.length ? `≤${bounds[index].toLocaleString()}` : `&gt;${bounds.at(-1).toLocaleString()}`}</span></div>`;
  }).join('')}</div>`;
}

export function page(summary, selected) {
  const { launch, push, updates, routes, versions, stacks } = summary;
  const slowest = Math.max(1, ...routes.map(({ p95 }) => p95 ?? 0));
  const link = (os, label) => `<a href="${os ? `?os=${encodeURIComponent(os)}` : '?'}"${os === selected ? ' aria-current="page"' : ''}>${escape(label)}</a>`;
  return `<!doctype html>
<html lang="ja">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>本番の性能とエラー</title>
<style>
  :root { color-scheme: light; --page: #f6f6f6; --surface: #fff; --text: #191919; --muted: #666; --line: #e6e6e6; --series: #257de0; }
  @media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { color-scheme: dark; --page: #111; --surface: #191919; --text: #efefef; --muted: #9c9c9c; --line: #303030; --series: #338ced; } }
  :root[data-theme="dark"] { color-scheme: dark; --page: #111; --surface: #191919; --text: #efefef; --muted: #9c9c9c; --line: #303030; --series: #338ced; }
  * { box-sizing: border-box; margin: 0; }
  body { background: var(--page); color: var(--text); font: 15px/1.5 system-ui, sans-serif; }
  main { max-width: 1080px; margin: 0 auto; padding: 32px 16px 64px; display: grid; gap: 16px; }
  header { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between; margin-bottom: 8px; }
  h1 { font-size: 24px; }
  h2 { font-size: 14px; font-weight: 600; }
  nav { display: flex; gap: 4px; }
  nav a { color: var(--muted); text-decoration: none; padding: 6px 14px; border-radius: 99px; }
  nav a[aria-current] { background: var(--surface); color: var(--text); font-weight: 600; }
  .tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 16px; }
  section, .tile { background: var(--surface); border-radius: 12px; padding: 20px; min-width: 0; }
  section { display: grid; gap: 16px; }
  .tile h2 { color: var(--muted); font-weight: 500; }
  .tile p { font-size: 32px; font-weight: 600; line-height: 1.3; }
  small { font-size: .5em; font-weight: 500; margin-left: 2px; color: var(--muted); }
  td small { font-size: .8em; }
  .scroll { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
  th { color: var(--muted); font-weight: 500; font-size: 13px; }
  th, td { padding: 8px 12px; text-align: right; border-top: 1px solid var(--line); white-space: nowrap; vertical-align: top; }
  thead th { border: 0; padding-top: 0; }
  th:first-child, td:first-child { text-align: left; padding-left: 0; }
  th:last-child, td:last-child { padding-right: 0; }
  .meter { display: inline-block; width: 96px; margin-right: 12px; vertical-align: middle; }
  .meter + b { display: inline-block; min-width: 64px; font-weight: inherit; }
  .meter i { display: block; height: 8px; min-width: 2px; margin-left: auto; background: var(--series); border-radius: 4px 0 0 4px; }
  .bars { display: flex; gap: 2px; height: 200px; }
  .bar { flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; position: relative; outline: 0; }
  .bar i { width: 100%; max-width: 56px; min-height: 1px; background: var(--series); border-radius: 4px 4px 0 0; }
  .bar span { flex: none; font-size: 12px; color: var(--muted); padding-top: 6px; border-top: 1px solid var(--line); width: 100%; text-align: center; }
  .bar:is(:hover, :focus-visible) i { opacity: .75; }
  .bar:is(:hover, :focus-visible)::after { content: attr(data-tip); position: absolute; top: -32px; z-index: 1; background: var(--text); color: var(--surface); font-size: 13px; padding: 4px 10px; border-radius: 6px; white-space: nowrap; }
  .bar:first-child::after { left: 0; }
  .bar:last-child::after { right: 0; }
  @media (max-width: 640px) { .bar:nth-child(even) span { color: transparent; } }
  details { border-top: 1px solid var(--line); padding-top: 12px; }
  summary { display: flex; gap: 12px; cursor: pointer; }
  summary b { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  summary span { color: var(--muted); }
  pre { overflow-x: auto; padding-top: 12px; font: 13px/1.7 ui-monospace, monospace; }
</style>
<main>
  <header><h1>本番の性能とエラー</h1><nav>${link(undefined, 'すべて')}${summary.systems.map((os) => link(os, os)).join('')}</nav></header>
  <div class="tiles">
    ${tile('起動の中央値', ms(launch.p50))}
    ${tile('遷移の中央値', ms(push.p50))}
    ${tile('予備のヒット率', percent(summary.spareHitRate))}
    ${tile('JSのエラー', number(summary.errors))}
    ${tile('WebViewの終了', number(summary.interruptions))}
    ${tile('更新の失敗率', percent(updates.failureRate))}
  </div>
  ${push.histogram ? `<section><h2>タップから遷移が始まるまで</h2>${histogram(push.histogram)}</section>` : ''}
  ${routes.length ? `<section><h2>画面</h2>${table(['ルート', '開いた回数', '中央値', '95%', '時間切れ', 'エラー', '表示失敗'], routes.map((r) => [
    escape(r.route), number(r.count), ms(r.p50),
    `${r.p95 === undefined ? '' : `<span class="meter"><i style="width:${(r.p95 / slowest) * 100}%"></i></span>`}<b>${ms(r.p95)}</b>`, percent(r.timeoutRate), number(r.errors), number(r.failed),
  ]))}</section>` : ''}
  ${versions.length ? `<section><h2>Webバンドルの版</h2>${table(['版', '起動', '遷移の中央値', '遷移の95%', '起動あたりのエラー'], versions.map((v) => [
    escape(v.version), number(v.launches), ms(v.push.p50), ms(v.push.p95), v.errorsPerLaunch === undefined ? '–' : v.errorsPerLaunch.toFixed(2),
  ]))}</section>` : ''}
  ${updates.failures.length || updates.reverted ? `<section><h2>更新の失敗</h2>${table(['理由', '回数'], [
    ...updates.failures.map(({ reason, count }) => [escape(reason), number(count)]), ...(updates.reverted ? [['起動できず前の版に戻した', number(updates.reverted)]] : []),
  ])}</section>` : ''}
  ${stacks.length ? `<section><h2>エラーの内訳</h2>${stacks.map((e) => `<details><summary><b>${escape(e.message ? `${e.type}: ${e.message}` : e.type)}</b><span>${
    escape(e.route ?? '予備')}</span><span>${escape(e.os)} ${escape(e.version ?? '')}</span><span>${number(e.count)}回</span></summary><pre>${escape(e.stack || 'スタックなし')}</pre></details>`).join('')}</section>` : ''}
</main>
</html>`;
}
