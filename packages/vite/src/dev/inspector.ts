/** The developer page of the dev server, at `/__mnwui/dev`: the screens of each device and what happens in them. */
import type { DevEvent, ErrorDetails } from './protocol.ts';

type Row = { kind: 'bridge' | 'metric' | 'error'; at: number; name: string; url: string; data: unknown; from?: 'web' | 'native'; ms?: number; state?: 'waiting' | 'failed' };
type Status = Extract<DevEvent, { type: 'status' }>;

const MAX_ROWS = 3_000;
const KINDS = { bridge: 'ブリッジ', metric: '計測', error: 'エラー' } as const;
const PHASES: Record<string, string> = { loading: '読み込み中', ready: '', idle: '未表示', hibernated: '休眠', failed: '失敗', native: 'ネイティブ' };

const devices = new Map<string, { status?: Status; rows: Row[] }>();
/** Calls that have no answer yet. */
const waiting = new Map<string, Row>();
const shown = new Set<Row['kind']>(['bridge', 'metric', 'error']);
let selected: string | undefined;
let filter = '';
let isPaused = false;
let isScheduled = false;

document.head.append(element('style', {}, `
  :root { color-scheme: light dark; font: 14px/1.5 system-ui, sans-serif; --line: light-dark(#e3e3e6, #333338); --soft: light-dark(#6b6b72, #9c9ca4); --panel: light-dark(#f6f6f8, #1d1d20); --accent: light-dark(#0a62d0, #6eaeff); --bad: light-dark(#c4231c, #ff8078); }
  * { box-sizing: border-box; }
  body { margin: 0; background: light-dark(#fff, #141416); }
  #app { display: grid; grid-template: auto minmax(0, 1fr) / 320px minmax(0, 1fr); height: 100dvh; }
  header { grid-column: 1 / -1; display: flex; gap: 8px; align-items: center; padding: 10px 16px; border-bottom: 1px solid var(--line); flex-wrap: wrap; }
  header input { flex: 1; min-width: 120px; }
  button, input { font: inherit; padding: 4px 12px; border: 1px solid var(--line); border-radius: 8px; background: none; color: inherit; }
  button { cursor: pointer; }
  button[aria-pressed=true] { background: var(--accent); border-color: var(--accent); color: light-dark(#fff, #10131a); }
  :focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
  aside { padding: 16px; border-right: 1px solid var(--line); overflow: auto; background: var(--panel); }
  aside ol { list-style: none; margin: 0 0 16px; padding: 0; border: 1px solid var(--line); border-radius: 10px; overflow: hidden; background: light-dark(#fff, #141416); }
  aside li { display: flex; justify-content: space-between; gap: 8px; padding: 8px 12px; overflow-wrap: anywhere; }
  aside li + li { border-top: 1px solid var(--line); }
  aside li[aria-current=true] { font-weight: 600; box-shadow: inset 3px 0 var(--accent); }
  aside li span:last-child { color: var(--soft); font-weight: 400; white-space: nowrap; }
  aside li[data-phase=hibernated] { color: var(--soft); }
  aside li[data-phase=failed] span:last-child { color: var(--bad); }
  dl { display: grid; grid-template-columns: 1fr auto; gap: 4px 12px; margin: 0; }
  dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; }
  main { overflow: auto; }
  details { border-bottom: 1px solid var(--line); }
  summary { display: grid; grid-template-columns: 104px 20px minmax(0, 1fr) minmax(0, 160px) 76px; gap: 8px; padding: 5px 16px; cursor: pointer; list-style: none; font-variant-numeric: tabular-nums; }
  summary::-webkit-details-marker { display: none; }
  summary:hover { background: var(--panel); }
  summary > * { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  summary > :first-child, summary > :nth-child(4) { color: var(--soft); }
  summary > :last-child { text-align: right; }
  .metric summary > :nth-child(3) { color: var(--accent); }
  .error summary > :nth-child(3), .failed summary > :nth-child(3) { color: var(--bad); }
  .waiting summary > :last-child { color: var(--bad); }
  pre { margin: 0; padding: 8px 16px 12px 148px; font: 12px/1.6 ui-monospace, monospace; white-space: pre-wrap; overflow-wrap: anywhere; }
  .empty { padding: 48px 16px; text-align: center; color: var(--soft); }
  @media (max-width: 760px) {
    #app { grid-template: auto auto minmax(0, 1fr) / minmax(0, 1fr); }
    aside { border-right: 0; border-bottom: 1px solid var(--line); max-height: 38dvh; }
    summary { grid-template-columns: 20px minmax(0, 1fr) 76px; }
    summary > :first-child, summary > :nth-child(4) { display: none; }
    pre { padding-left: 44px; }
  }
`));

const header = element('header');
const aside = element('aside');
const main = element('main');
document.getElementById('app')!.append(header, aside, main);

const search = element('input', { type: 'search', placeholder: '絞り込む', 'aria-label': '絞り込む' });
search.addEventListener('input', () => { filter = search.value.toLowerCase(); drawRows(); });
const deviceButtons = element('span', { style: 'display:contents' });
header.append(
  deviceButtons,
  search,
  ...Object.entries(KINDS).map(([kind, label]) => toggle(label, true, (on) => {
    if (on) shown.add(kind as Row['kind']); else shown.delete(kind as Row['kind']);
    drawRows();
  })),
  toggle('一時停止', false, (on) => { isPaused = on; if (!on) draw(); }),
  button('消す', () => { for (const device of devices.values()) device.rows = []; waiting.clear(); drawRows(); }),
  button('全画面を読み直す', () => void fetch('/__mnwui/dev/reload', { method: 'POST' })),
);

const source = new EventSource('/__mnwui/dev/events');
// The server sends its history again after a reconnect.
source.addEventListener('open', () => { devices.clear(); waiting.clear(); schedule(); });
source.addEventListener('message', ({ data }) => { receive(JSON.parse(data) as DevEvent); schedule(); });

function receive(event: DevEvent): void {
  let device = devices.get(event.device);
  if (!device) devices.set(event.device, (device = { rows: [] }));
  selected ??= event.device;
  switch (event.type) {
    case 'status':
      device.status = event;
      return;
    case 'metric':
      device.rows.push({ kind: 'metric', at: event.at, name: event.name, url: String(event.fields.url ?? ''), data: event.fields, ms: event.fields.ms as number | undefined });
      break;
    case 'error':
      device.rows.push({ kind: 'error', at: event.at, name: `${event.error.name}: ${event.error.message}`, url: event.url, data: event.error });
      break;
    case 'bridge': {
      const { from, at, kind, id, name = '', ok, data } = event.message;
      if (kind === 'result') {
        const key = `${event.page} ${id}`;
        const call = waiting.get(key);
        waiting.delete(key);
        if (!call) return;
        call.ms = at - call.at;
        call.state = ok ? undefined : 'failed';
        call.data = { params: call.data, [ok ? 'value' : 'error']: data };
        return;
      }
      const row: Row = { kind: 'bridge', at, name, url: event.url, data, from, state: kind === 'call' ? 'waiting' : undefined };
      if (kind === 'call') waiting.set(`${event.page} ${id}`, row);
      device.rows.push(row);
    }
  }
  if (device.rows.length > MAX_ROWS) device.rows.shift();
}

function schedule(): void {
  if (isScheduled || isPaused) return;
  isScheduled = true;
  requestAnimationFrame(() => { isScheduled = false; draw(); });
}

function draw(): void {
  if (isPaused) return;
  drawDevices();
  drawStatus();
  drawRows();
}

function drawDevices(): void {
  // New buttons only when they differ, so that a click is not lost.
  const key = JSON.stringify([selected, ...[...devices].map(([name, { status }]) => [name, status?.model])]);
  if (deviceButtons.dataset.key === key) return;
  deviceButtons.dataset.key = key;
  deviceButtons.replaceChildren(...[...devices].map(([name, { status }]) => {
    const item = button(status?.model ? `${status.model} (${name})` : name, () => { selected = name; draw(); });
    item.setAttribute('aria-pressed', String(name === selected));
    return item;
  }));
}

function drawStatus(): void {
  const status = selected === undefined ? undefined : devices.get(selected)?.status?.status;
  aside.hidden = !status;
  main.style.gridColumn = status ? '' : '1 / -1';
  if (!status) return;
  // Each stack starts with a tab or with the first screen of a modal.
  const stacks: (typeof status.screens)[] = [];
  for (const screen of status.screens) {
    if (stacks.length === 0 || ['tab-root', 'modal', 'sheet'].includes(screen.presentation)) stacks.push([]);
    stacks.at(-1)!.push(screen);
  }
  const count = (label: string, value: string | number) => [element('dt', {}, label), element('dd', {}, String(value))];
  aside.replaceChildren(
    // The top of the stack is on top here too.
    ...stacks.map((stack) => element('ol', {}, ...stack.toReversed().map((screen) => element(
      'li', { 'aria-current': String(screen.isVisible), 'data-phase': screen.phase }, element('span', {}, screen.url), element('span', {}, PHASES[screen.phase] ?? screen.phase),
    )))),
    element('dl', {}, ...count('画面のWebView', status.liveWebViews), ...count('使える予備', `${status.warmSpareWebViews} / ${status.spareWebViews}`)),
  );
}

const drawn = new WeakMap<Row, HTMLElement>();

function drawRows(): void {
  const rows = (selected === undefined ? [] : devices.get(selected)!.rows)
    .filter((row) => shown.has(row.kind) && (!filter || `${row.name} ${row.url}`.toLowerCase().includes(filter)))
    .sort((a, b) => a.at - b.at);
  if (rows.length === 0) {
    main.replaceChildren(element('p', { class: 'empty' }, devices.size === 0 ? 'アプリを開くとここに出ます' : 'ありません'));
    return;
  }
  const isAtEnd = main.scrollTop + main.clientHeight > main.scrollHeight - 40;
  const items = rows.map(drawRow);
  // Rows that stay keep their place, so an open one does not close and a selection is not lost.
  items.forEach((item, i) => { if (main.children[i] !== item) main.insertBefore(item, main.children[i] ?? null); });
  while (main.children.length > items.length) main.lastElementChild!.remove();
  if (isAtEnd) main.scrollTop = main.scrollHeight;
}

function drawRow(row: Row): HTMLElement {
  let item = drawn.get(row);
  if (!item) {
    item = element('details');
    item.append(element('summary'));
    item.addEventListener('toggle', () => fill(row, item!));
    drawn.set(row, item);
  }
  const key = `${row.state} ${row.ms}`;
  if (item.dataset.key === key) return item;
  item.dataset.key = key;
  item.className = `${row.kind} ${row.state ?? ''}`;
  const time = new Date(row.at);
  item.firstElementChild!.replaceChildren(
    element('time', {}, `${time.toLocaleTimeString('ja-JP')}.${String(time.getMilliseconds()).padStart(3, '0')}`),
    element('span', { title: row.from === 'web' ? 'Webからネイティブへ' : row.from === 'native' ? 'ネイティブからWebへ' : '' }, row.from === 'web' ? '↑' : row.from === 'native' ? '↓' : ''),
    element('span', {}, row.name),
    element('span', {}, row.url),
    element('span', {}, row.state === 'waiting' ? '返事待ち' : row.ms === undefined ? '' : `${Math.round(row.ms)} ms`),
  );
  fill(row, item);
  return item;
}

function fill(row: Row, item: HTMLElement): void {
  item.querySelector('pre')?.remove();
  if ((item as HTMLDetailsElement).open) item.append(element('pre', {}, row.kind === 'error' ? describe(row.data as ErrorDetails) : JSON.stringify(row.data, null, 2)));
}

const describe = ({ stack, frame }: ErrorDetails) => [frame, ...stack.map((f) => `${f.name} ${f.file}:${f.line}:${f.column}`.trim())].filter(Boolean).join('\n');

function toggle(label: string, initial: boolean, onChange: (on: boolean) => void): HTMLButtonElement {
  const item = button(label, () => {
    const on = item.getAttribute('aria-pressed') !== 'true';
    item.setAttribute('aria-pressed', String(on));
    onChange(on);
  });
  item.setAttribute('aria-pressed', String(initial));
  return item;
}

function button(label: string, onClick: () => void): HTMLButtonElement {
  const item = element('button', { type: 'button' }, label);
  item.addEventListener('click', onClick);
  return item;
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, attributes: Record<string, string> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const item = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) if (value) item.setAttribute(name, value);
  item.append(...children);
  return item;
}
