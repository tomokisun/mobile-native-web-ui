/**
 * Runs in every page of the dev server, before the app. It swaps changed screens in, shows errors
 * with their place in the source, and tells the dev server what goes over the bridge.
 */
import type { DevClient, DevRuntime, Envelope, RenderParams, ShellInfo } from '@mnwui/bridge';
import type { Json, Manifest, ManifestRoute, ScreenOptions } from '@mnwui/bridge/contract';
import type { BridgeMessage, Device, ErrorDetails, ErrorReport, PageReport } from './protocol.ts';

type Entry = ManifestRoute & { load(): Promise<any> };
type Overlay = HTMLElement & { close(): void };

const hot = import.meta.hot!;
const DEV_PATH = '/__mnwui/dev';
/** Bridge messages longer than this are cut. */
const MAX_DATA = 4_000;
const HIDDEN = '(hidden)';

const shell = (): Pick<ShellInfo, 'platform' | 'osVersion'> => window.__MNWUI_SHELL__ ?? { platform: 'browser', osVersion: '' };
const device = (): Device => ({ platform: shell().platform, osVersion: shell().osVersion });
const page = Math.random().toString(36).slice(2, 8);

let runtime: DevRuntime | undefined;
let manifest: Manifest | undefined;
let entries: Entry[] = [];
let files: string[] = [];
/** The screen this page shows. */
let url = '';
let shown: ManifestRoute | undefined;
/** The screen could not be drawn, or stopped being drawn. */
let broken = false;
let changed = false;

// region Hot updates

/** Called by `virtual:mnwui/screens`, once per page. */
export function connect(screens: Entry[], paths: string[], routes: Manifest): Entry[] {
  [entries, files, manifest] = [screens, paths, routes];
  return screens;
}

/** The code of a screen, or of something it uses, was replaced. */
export function replaced(index: number, module: unknown): void {
  entries[index].load = async () => module;
  if (entries[index] === shown) changed = true;
}

hot.on('vite:beforeUpdate', () => runtime?.keep());
hot.on('vite:afterUpdate', async () => {
  // A component that is a module of its own is swapped by React alone.
  if (!changed && !broken) return closeOverlay();
  changed = false;
  await refreshComponents();
  await update();
});

async function update(): Promise<void> {
  broken = false;
  // `failed` hears about an error.
  await runtime?.update().then(closeOverlay, () => {});
}

/** React only keeps the state of a component whose new version it was told about. */
async function refreshComponents(): Promise<void> {
  const refresh = await import(/* @vite-ignore */ `${'/@react-refresh'}`).catch(() => undefined);
  const Component = () => null;
  refresh?.validateRefreshBoundaryAndEnqueueUpdate?.('mnwui', { Component }, { Component });
  // It waits for 16 ms before it tells React.
  await new Promise((resolve) => setTimeout(resolve, 20));
}

hot.on('mnwui:manifest', (next: Manifest) => {
  manifest = next;
  const before: ScreenOptions = shown?.options ?? {};
  for (const entry of entries) {
    const route = next.routes.find((r) => r.pattern === entry.pattern);
    if (route) Object.assign(entry, { options: undefined, preload: undefined, native: undefined }, route);
  }
  runtime?.emit('dev.manifest', next);
  const isNew = ([key, value]: [string, unknown]) => JSON.stringify(value) !== JSON.stringify(before[key as keyof ScreenOptions]);
  const options = Object.fromEntries(Object.entries(shown?.options ?? {}).filter(isNew));
  if (Object.keys(options).length > 0) runtime?.setOptions(options);
});

// endregion
// region Errors

const seen = new WeakSet<object>();
let last = { text: '', at: 0 };

async function report(error: unknown, module?: string): Promise<void> {
  if (typeof error === 'object' && error !== null) {
    if (seen.has(error)) return;
    seen.add(error);
  }
  const known = error instanceof Error ? error : undefined;
  if (known?.name === 'AbortError') return;
  // A change makes React and the runtime draw a screen, and both may run into the same error.
  const text = known?.stack ?? String(error);
  const isRepeated = text === last.text && Date.now() - last.at < 1_000;
  last = { text, at: Date.now() };
  if (isRepeated) return;
  const body: ErrorReport = {
    device: device(), url, name: known?.name ?? 'Error', message: known?.message ?? String(error), stack: known?.stack ?? '', module,
  };
  const details = await fetch(`${DEV_PATH}/error`, { method: 'POST', body: JSON.stringify(body) })
    .then((response) => response.json() as Promise<ErrorDetails>)
    .catch((): ErrorDetails => ({ name: body.name, message: body.message, stack: [] }));
  show(details);
}

const overlays = () => document.querySelectorAll<Overlay>('mnwui-error-overlay');

/** The window Vite shows for errors of the compiler, where a tap on a file opens it in the editor. */
function show({ name, message, stack, frame }: ErrorDetails): void {
  const Base = customElements.get('vite-error-overlay') as (new (error: object) => Overlay) | undefined;
  // Vite already shows what does not compile.
  if (!Base || document.querySelector('vite-error-overlay')) return;
  if (!customElements.get('mnwui-error-overlay')) {
    // Under a name of its own, because Vite reloads the page when its own window is there at the first update.
    customElements.define('mnwui-error-overlay', class extends Base {});
  }
  closeOverlay();
  const [top] = stack;
  const Overlay = customElements.get('mnwui-error-overlay') as new (error: object) => Overlay;
  const overlay = new Overlay({
    message: `${name}: ${message}${frame ? `\n${frame}` : ''}`,
    frame,
    loc: top && { file: top.file, line: top.line, column: top.column },
    stack: stack.slice(1).map((f) => `${f.name} ${f.file}:${f.line}:${f.column}`).join('\n'),
  });
  // Its own listener has closed it by then.
  overlay.addEventListener('click', () => { if (broken) void update(); });
  document.body.append(overlay);
}

function closeOverlay(): void {
  overlays().forEach((overlay) => overlay.close());
}

const DID_NOT_LOAD = /dynamically imported module|Importing a module script failed|error loading dynamically/;

addEventListener('error', (event) => {
  if (event.target instanceof HTMLScriptElement) {
    void report(new Error('アプリを読み込めませんでした'), new URL(event.target.src).pathname);
    startWithoutRuntime();
  } else if (event instanceof ErrorEvent && event.error) {
    void report(event.error);
    // What the entry of the app throws. Later the app goes on.
    if (document.readyState !== 'complete') setTimeout(startWithoutRuntime);
  }
}, true);
addEventListener('unhandledrejection', ({ reason }) => void report(reason));

/**
 * The app did not start, so nobody would answer the shell and it would wait for good. This answers,
 * and the shell shows the page with the error. Vite reloads the page once the code is fixed.
 */
function startWithoutRuntime(): void {
  const ios = window.webkit?.messageHandlers?.mnwuiBridge;
  const android = window.mnwuiBridge;
  if (runtime || (!ios && !android)) return;
  runtime = { keep: () => {}, update: async () => location.reload(), setOptions: () => {}, emit: () => {} };
  broken = true;
  let state: Json = { scrollY: 0, values: {}, fields: {} };
  const answer = (method: string, params: any): unknown => {
    switch (method) {
      case 'render': {
        const at = Date.now();
        ({ url } = params as RenderParams);
        state = params.state ?? state;
        return { url, receivedAt: at, committedAt: at, readyAt: at, frameVia: 'raf' };
      }
      case 'captureState': return state;
      case 'confirmBack': return { allow: true };
      default: return null;
    }
  };
  const receive = async (envelope: Envelope) =>
    (envelope.kind === 'call' ? { v: 1 as const, kind: 'result' as const, id: envelope.id, ok: true as const, value: answer(envelope.method, envelope.params) } : undefined);
  const ready = { v: 1, kind: 'event', topic: 'runtime.ready', payload: { at: Date.now(), bundleVersion: '0.0.0' } };
  if (ios) {
    window.__mnwui = { receive };
    void ios.postMessage(ready).catch(() => {});
  } else if (android) {
    android.onmessage = async ({ data }) => {
      const result = await receive(JSON.parse(data));
      if (result) android.postMessage(JSON.stringify(result));
    };
    android.postMessage(JSON.stringify(ready));
  }
}

// endregion
// region Bridge

const calls = new Map<string, string>();
let messages: BridgeMessage[] = [];

function trace(from: 'web' | 'native', envelope: Envelope): void {
  const message: BridgeMessage = { from, at: Date.now(), kind: envelope.kind };
  if (envelope.kind === 'event') {
    message.name = envelope.topic;
    message.data = shorten(envelope.payload);
  } else {
    // Each side counts its own calls.
    message.id = envelope.id;
    if (envelope.kind === 'call') {
      message.name = `${envelope.module}.${envelope.method}`;
      calls.set(envelope.id, message.name);
      message.data = message.name === 'storage.set' ? { ...(envelope.params as object), value: HIDDEN } : shorten(envelope.params);
    } else {
      const name = calls.get(envelope.id) ?? '';
      calls.delete(envelope.id);
      message.name = name;
      message.ok = envelope.ok;
      if (!envelope.ok) message.data = envelope.error;
      else message.data = name === 'storage.get' ? HIDDEN : shorten(envelope.value);
    }
  }
  if (messages.push(message) === 1) setTimeout(flush, 100);
}

function shorten(value: unknown): Json {
  // Access tokens and the address of the device for notifications.
  const text = JSON.stringify(value, (key, v) => (key === 'token' && typeof v === 'string' ? HIDDEN : v)) ?? 'null';
  return text.length > MAX_DATA ? `${text.slice(0, MAX_DATA)}…` : JSON.parse(text) as Json;
}

function flush(): void {
  hot.send('mnwui:page', { device: device(), page, url, messages } satisfies PageReport);
  messages = [];
}

// endregion

const client: DevClient = {
  trace,
  start(next) {
    runtime = next;
    if (manifest) next.emit('dev.manifest', manifest);
  },
  opened(next, route) {
    [url, shown] = [next, route];
  },
  failed(error) {
    broken = true;
    if (!shown) return void report(new Error(`${url} に合うルートの画面がありません`));
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
    const didNotLoad = cause instanceof Error && DID_NOT_LOAD.test(cause.message);
    void report(cause, didNotLoad ? files[entries.indexOf(shown as Entry)] : undefined);
  },
};
window.__MNWUI_DEV__ = client;
