import {
  BridgeError, devClient, emit, handle, hasTransport, matchRoute, native, now, on, shell,
  type AccessToken, type FrameSource, type Manifest, type RenderParams, type RenderResult, type ScreenState,
} from '@mnwui/bridge';
import type { ShellHandlers } from '@mnwui/bridge/testing';
import { QueryClientProvider, onlineManager } from '@tanstack/react-query';
import { Component, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { hydrateStore, startStoreSync } from './appState.ts';
import { startAuth } from './auth.ts';
import { reportBackground } from './background.ts';
import { followHomeIndicator } from './bottomInset.ts';
import { ScreenContext, type LoaderData, type ScreenContextValue } from './context.ts';
import { startContrast } from './contrast.ts';
import { captureFields, rememberSecrets, restoreFields } from './fields.ts';
import { startFocusReturn } from './focusReturn.ts';
import { keepPlace } from './keepPlace.ts';
import { startOnline } from './online.ts';
import { reportPans } from './pan.ts';
import { onPrefetch } from './prefetch.ts';
import { ensureQuery, isQuerySpec, queryClient, startQuerySync, type QuerySpec } from './query.ts';
import { startResults } from './results.ts';
import type { ScreenDefinition, ScreenEntry } from './screen.ts';
import { startScreenHandlers } from './screenHandlers.ts';
import { startTextSize } from './textSize.ts';
import { startRipples } from './ui/ripple.ts';
import { startTyping } from './typing.ts';
import { startWrites, type Write } from './writes.ts';

export interface AppConfig {
  /** `import { screens } from 'virtual:mnwui/screens'` */
  screens: ScreenEntry[];
  bundleVersion?: string;
  /** Providers shared by every screen. */
  wrapper?: (props: { children: ReactNode }) => ReactNode;
  /** Stands in for the app's own native modules when a screen runs in a plain browser: `() => import('./native.browser')`. */
  browser?: () => Promise<{ default: ShellHandlers }>;
  /** Everything made with `defineWrite`. Any screen may be the one that sends what waits. */
  writes?: Write[];
  /**
   * The token `authFetch` sends after `login()` in a plain browser, where no shell issues one. Give it
   * only while `import.meta.env.DEV`, or the bundle contains it.
   */
  browserAccessToken?: () => AccessToken | Promise<AccessToken>;
}

/** How long a loader may run before the screen's skeleton is drawn. */
const FALLBACK_DELAY = 32;
/** A WebView outside the window may get no frames, so a timer races rAF. */
const HIDDEN_FRAME_TIMEOUT = 50;
/** Inside the window a frame always comes, late on a busy device. Ready before it, a page is pushed empty. */
const FRAME_TIMEOUT = 500;
const STATE_SETTLE = 250;

/**
 * With `cover` WebKit does not count the insets of the bars, so `scrollY`, client coordinates
 * and `:active` are off by their height. Android needs `cover` for its `safe-area-inset-*`.
 */
function startBelowTheBars(): void {
  const viewport = document.querySelector<HTMLMetaElement>('meta[name=viewport]');
  if (viewport) viewport.content = viewport.content.replace(/,?\s*viewport-fit=cover/, '');
}

/** Resolves with a function that takes the screen down again. An app never needs it, tests do. */
export async function startApp({ screens, bundleVersion = '0.0.0', wrapper, writes = [], browser, browserAccessToken }: AppConfig): Promise<() => void> {
  // The dev client shows these errors itself.
  const root = createRoot(document.getElementById('root')!, devClient() && { onCaughtError() {} });
  const running = new AbortController();
  const { signal } = running;
  const runtime = new Runtime(root, screens, wrapper, signal);
  handle('screen', 'render', (params) => runtime.render(params));
  handle('screen', 'captureState', async () => runtime.captureState());
  startScreenHandlers(() => runtime.refetch());
  startResults();
  startStoreSync();
  const stopQuerySync = startQuerySync();
  startAuth();
  startFocusReturn(signal);
  startContrast(signal);
  onPrefetch((url) => runtime.prefetch(url));
  startTyping(signal);
  startOnline();
  // iOS applies :active only when the document listens for touches.
  document.addEventListener('touchstart', () => {}, { passive: true, signal });
  addEventListener('unhandledrejection', ({ reason }) => reportError(reason), { signal });
  // Notices such as "ResizeObserver loop completed" come without an error.
  addEventListener('error', ({ error }) => { if (error) reportError(error); }, { signal });
  const stop = () => {
    running.abort();
    stopQuerySync();
    startWrites([]);
    root.unmount();
    const { dataset } = document.documentElement;
    for (const key of ['ios26', 'largeTitle', 'opening']) delete dataset[key];
  };

  // Native shells never load this chunk.
  let store = {};
  if (!hasTransport()) {
    const { installBrowserShell } = await import('@mnwui/bridge/browser');
    // Only the shells read the manifest otherwise. Tests and other servers may have none.
    const manifest: Partial<Manifest> = await fetch('/mnwui.json').then((response) => response.json()).catch(() => ({}));
    ({ store } = installBrowserShell({
      locales: manifest.locales, tabs: manifest.tabs, accessToken: browserAccessToken, routeFor: (path) => matchRoute(screens, path)?.route,
      handlers: (await browser?.())?.default,
    }));
  }
  document.documentElement.dataset.platform = shell().platform;
  if (shell().platform === 'ios') {
    startBelowTheBars();
    reportPans(signal);
    followHomeIndicator(signal);
    startTextSize(signal);
    // ui.css follows the look of the system.
    if (parseInt(shell().osVersion) >= 26) document.documentElement.dataset.ios26 = '';
  }
  if (shell().platform === 'android') startRipples(signal);
  const { language } = shell();
  if (language) {
    document.documentElement.lang = language.locale;
    document.documentElement.dir = language.direction;
  }
  startWrites(writes);
  devClient()?.start({ keep: () => runtime.keep(), update: () => runtime.update(), setOptions: (options) => void native.screen.setOptions(options), emit });
  emit('runtime.ready', { at: now(), bundleVersion });

  if (shell().platform === 'browser') {
    await runtime.render({ screenId: 'browser', url: location.pathname + location.search, presentation: 'push', store, online: navigator.onLine });
    return stop;
  }
  // Evaluated after `ready` so preloading never delays the spare.
  for (const entry of screens) if (entry.preload) void entry.load();
  return stop;
}

class Runtime {
  private context?: ScreenContextValue;
  private rendered = false;
  /** Set while a change waits to be reported. */
  private settle?: ReturnType<typeof setTimeout>;
  private readonly dev = devClient();
  private params?: RenderParams;
  /** Set while the page shows an error of the dev client. */
  private broken = false;
  private attempt = 0;
  /** What the page held before it broke. */
  private kept?: ScreenState;
  private updating: Promise<void> = Promise.resolve();

  constructor(
    private readonly root: Root,
    private readonly screens: ScreenEntry[],
    private readonly wrapper: AppConfig['wrapper'],
    private readonly signal: AbortSignal,
  ) {
    signal.addEventListener('abort', () => clearTimeout(this.settle));
  }

  async render(params: RenderParams): Promise<RenderResult> {
    if (this.rendered) throw new BridgeError('already_rendered', 'a WebView shows one screen');
    if (!this.dev) return this.draw(params);
    this.params = params;
    this.dev.opened(params.url, matchRoute(this.screens, new URL(params.url, 'https://mnwui.invalid').pathname)?.route);
    const receivedAt = now();
    const drawing = this.draw(params);
    this.updating = drawing.then(() => {}, () => {});
    try {
      return await drawing;
    } catch (error) {
      // The page stays, so that the screen appears as soon as the code is fixed.
      this.fail(error);
      const result: RenderResult = { url: params.url, receivedAt, committedAt: now(), readyAt: now(), frameVia: 'raf' };
      emit('screen.ready', result);
      return result;
    }
  }

  keep(): void {
    if (this.rendered && !this.broken) this.kept = this.captureState();
  }

  /** The code changed while the dev server runs. */
  update(): Promise<void> {
    const next = this.updating.then(() => this.redraw());
    this.updating = next.catch(() => {});
    return next;
  }

  private async redraw(): Promise<void> {
    if (!this.params) return;
    try {
      if (!this.rendered) {
        await this.draw(this.params);
      } else {
        const { match, screen, data } = await this.prepare(this.params);
        this.context = { ...this.context!, data, options: match.route.options ?? {} };
        const wasBroken = this.broken;
        if (wasBroken) this.attempt += 1;
        this.broken = false;
        this.commit(screen);
        if (wasBroken && this.kept) {
          restoreFields(this.kept.fields);
          window.scrollTo(0, this.kept.scrollY);
        }
        // The loader may ask for something else now, under the same key.
        void this.refetch();
      }
      this.broken = false;
    } catch (error) {
      this.fail(error);
      throw error;
    }
  }

  private fail(error: unknown): void {
    this.broken = true;
    this.dev?.failed(error);
  }

  private async draw({ screenId, url, state, store, online }: RenderParams): Promise<RenderResult> {
    const receivedAt = now();
    hydrateStore(store);
    onlineManager.setOnline(online ?? true);
    const { match, screen, data, query } = await this.prepare({ url, state });

    this.context = {
      route: { screenId, url, pattern: match.route.pattern, params: match.params, query },
      data,
      state: state ?? { scrollY: 0, values: {}, fields: {} },
      options: match.route.options ?? {},
      stateChanged: () => this.stateChanged(),
    };
    const { dataset } = document.documentElement;
    if (this.context.options.largeTitle) dataset.largeTitle = '';
    // A page that goes back to where it was needs the heights of all its rows at once.
    if (this.context.state.scrollY === 0) dataset.opening = '';
    try {
      this.commit(screen);
    } catch (error) {
      delete dataset.opening;
      flushSync(() => this.root.render(null));
      // The reply only carries the message.
      reportError((error as BridgeError).cause);
      throw error;
    }
    this.rendered = true;
    const committedAt = now();
    rememberSecrets();
    if (state) {
      restoreFields(state.fields);
      window.scrollTo(0, state.scrollY);
    }
    const frameVia = await presentedFrame();
    on('screen.focus', () => { delete dataset.opening; });
    const result: RenderResult = { url, receivedAt, committedAt, readyAt: now(), frameVia };
    if (shell().platform === 'ios') reportBackground(this.signal);
    emit('screen.ready', result);
    const { signal } = this;
    keepPlace(signal);
    addEventListener('scroll', () => this.stateChanged(), { passive: true, signal });
    addEventListener('input', () => this.stateChanged(), { passive: true, signal });
    // The shell saves its screens soon after this, and the app can be ended at any time from then on.
    on('app.state', (event) => { if (event.state !== 'active') this.reportState(); });
    return result;
  }

  /** Queries land in the shared cache. The screen that opens next reports a failure, if it fails there too. */
  prefetch(url: string): boolean {
    const { origin, pathname, searchParams } = new URL(url, 'https://mnwui.invalid');
    const match = origin === 'https://mnwui.invalid' ? matchRoute(this.screens, pathname) : undefined;
    if (!match?.route.preload) return false;
    void match.route.load()
      .then(async ({ default: screen }) => load(await screen.loader?.({ url, params: match.params, query: searchParams })))
      .catch(() => {});
    return true;
  }

  /** Loads the code and the data of a screen. */
  private async prepare({ url, state }: Pick<RenderParams, 'url' | 'state'>) {
    const { pathname, searchParams: query } = new URL(url, 'https://mnwui.invalid');
    const match = matchRoute(this.screens, pathname);
    if (!match) throw new BridgeError('route_not_found', url);

    const { default: screen } = await match.route.load();
    // An update keeps the screen in view while its loader runs.
    const Skeleton = this.rendered ? undefined : screen.skeleton;
    const fallback = Skeleton && setTimeout(() => {
      flushSync(() => this.root.render(<Skeleton />));
      emit('screen.fallback', {});
    }, FALLBACK_DELAY);
    let data: LoaderData;
    try {
      data = await load(await screen.loader?.({ url, params: match.params, query, restored: state?.values }));
    } catch (error) {
      if (Skeleton) flushSync(() => this.root.render(null));
      throw new BridgeError('loader_failed', error instanceof Error ? error.message : String(error), { cause: error });
    } finally {
      clearTimeout(fallback);
    }
    return { match, screen, data, query };
  }

  /** Puts the screen into the page, or throws what it threw. */
  private commit(screen: ScreenDefinition<any>): void {
    let failure: Error | undefined;
    let isCommitting = true;
    const Content = screen.component;
    const Wrapper = this.wrapper;
    flushSync(() => this.root.render(
      <Boundary
        key={this.attempt}
        onError={(error) => { if (isCommitting) failure = error; else if (this.dev) this.fail(error); else reportFailure(error); }}
      >
        <QueryClientProvider client={queryClient}>
          <ScreenContext.Provider value={this.context!}>
            {Wrapper ? <Wrapper><Content /></Wrapper> : <Content />}
          </ScreenContext.Provider>
        </QueryClientProvider>
      </Boundary>,
    ));
    isCommitting = false;
    if (failure) throw new BridgeError('render_failed', failure.message, { cause: failure });
  }

  captureState(): ScreenState {
    return { scrollY: window.scrollY, values: this.context?.state.values ?? {}, fields: captureFields() };
  }

  async refetch(): Promise<void> {
    const data = this.context?.data;
    const specs = data?.kind === 'query' ? [data.spec] : data?.kind === 'record' ? data.specs.map(([, spec]) => spec) : [];
    await Promise.all(specs.map(({ queryKey }) => queryClient.refetchQueries({ queryKey, exact: true })));
  }

  private stateChanged(): void {
    clearTimeout(this.settle);
    this.settle = setTimeout(() => this.reportState(), STATE_SETTLE);
  }

  private reportState(): void {
    if (this.settle === undefined) return;
    clearTimeout(this.settle);
    this.settle = undefined;
    emit('screen.state', this.captureState());
  }
}

async function load(value: unknown): Promise<LoaderData> {
  if (isQuerySpec(value)) {
    await ensureQuery(value);
    return { kind: 'query', spec: value };
  }
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    const specs = Object.entries(value).filter((entry): entry is [string, QuerySpec] => isQuerySpec(entry[1]));
    if (specs.length > 0) {
      await Promise.all(specs.map(([, spec]) => ensureQuery(spec)));
      return { kind: 'record', value: value as Record<string, unknown>, specs };
    }
  }
  return { kind: 'value', value };
}

/**
 * Resolves once the committed frame has been painted. A task queued from inside rAF runs right
 * after that frame's layout and paint, one frame sooner than a second rAF would.
 */
function presentedFrame(): Promise<FrameSource> {
  return new Promise((resolve) => {
    const painted = new MessageChannel();
    const done = (via: FrameSource) => { clearTimeout(timer); painted.port1.close(); resolve(via); };
    const timer = setTimeout(done, document.hidden ? HIDDEN_FRAME_TIMEOUT : FRAME_TIMEOUT, 'timeout');
    painted.port1.onmessage = () => done('raf');
    requestAnimationFrame(() => painted.port2.postMessage(null));
  });
}

const toPayload = (error: unknown) =>
  (error instanceof Error ? { name: error.name, message: error.message, stack: error.stack } : { message: String(error) });
const reportFailure = (error: unknown) => emit('screen.failed', toPayload(error));
const reportError = (error: unknown) => emit('runtime.error', toPayload(error));

class Boundary extends Component<{ children: ReactNode; onError(error: Error): void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error) { this.props.onError(error); }
  render() { return this.state.failed ? null : this.props.children; }
}
