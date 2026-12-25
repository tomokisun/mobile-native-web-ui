import {
  BridgeError, emit, handle, hasTransport, matchRoute, now, on, shell,
  type FrameSource, type RenderParams, type RenderResult, type ScreenState,
} from '@mnwui/bridge';
import { QueryClientProvider } from '@tanstack/react-query';
import { Component, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { hydrateStore, startStoreSync } from './appState.ts';
import { startAuth } from './auth.ts';
import { ScreenContext, type LoaderData, type ScreenContextValue } from './context.ts';
import { captureFields, restoreFields } from './fields.ts';
import { ensureQuery, isQuerySpec, queryClient, startQuerySync, type QuerySpec } from './query.ts';
import { startResults } from './results.ts';
import type { ScreenEntry } from './screen.ts';
import { startScreenHandlers } from './screenHandlers.ts';

export interface AppConfig {
  /** `import { screens } from 'virtual:mnwui/screens'` */
  screens: ScreenEntry[];
  bundleVersion?: string;
  /** Providers shared by every screen. */
  wrapper?: (props: { children: ReactNode }) => ReactNode;
}

/** How long a loader may run before the screen's skeleton is drawn. */
const FALLBACK_DELAY = 32;
/** Off-screen WebViews may throttle rAF, so a timer races it. */
const FRAME_TIMEOUT = 50;
const STATE_SETTLE = 250;
/** Leaves the transition and the first frames alone. */
const ACCESSIBILITY_DELAY = 500;

/**
 * With `cover` WebKit does not count the insets of the bars, so `scrollY`, client coordinates
 * and `:active` are off by their height. Android needs `cover` for its `safe-area-inset-*`.
 */
function startBelowTheBars(): void {
  const viewport = document.querySelector<HTMLMetaElement>('meta[name=viewport]');
  if (viewport) viewport.content = viewport.content.replace(/,?\s*viewport-fit=cover/, '');
}

/**
 * Android WebView can lose the update that puts the screen into its accessibility tree, which
 * leaves TalkBack an empty page. A new role on the root makes it build that part again.
 */
function rebuildAccessibilityTree(root: HTMLElement): void {
  const stop = on('screen.focus', () => {
    stop();
    setTimeout(() => root.setAttribute('role', 'main'), ACCESSIBILITY_DELAY);
  });
}

export async function startApp({ screens, bundleVersion = '0.0.0', wrapper }: AppConfig): Promise<void> {
  const container = document.getElementById('root')!;
  const root = createRoot(container);
  const runtime = new Runtime(root, screens, wrapper);
  handle('screen', 'render', (params) => runtime.render(params));
  handle('screen', 'captureState', async () => runtime.captureState());
  startScreenHandlers(() => runtime.refetch());
  startResults();
  startStoreSync();
  startQuerySync();
  startAuth();
  // iOS applies :active only when the document listens for touches.
  document.addEventListener('touchstart', () => {}, { passive: true });
  addEventListener('unhandledrejection', ({ reason }) => reportError(reason));

  // Native shells never load this chunk.
  let store = {};
  if (!hasTransport()) {
    const { installBrowserShell } = await import('@mnwui/bridge/browser');
    ({ store } = installBrowserShell({ optionsFor: (path) => matchRoute(screens, path)?.route.options }));
  }
  document.documentElement.dataset.platform = shell().platform;
  if (shell().platform === 'ios') startBelowTheBars();
  if (shell().platform === 'android') rebuildAccessibilityTree(container);
  emit('runtime.ready', { at: now(), bundleVersion });

  if (shell().platform === 'browser') {
    await runtime.render({ screenId: 'browser', url: location.pathname + location.search, presentation: 'push', store });
    return;
  }
  // Evaluated after `ready` so preloading never delays the spare.
  for (const entry of screens) if (entry.preload) void entry.load();
}

class Runtime {
  private context?: ScreenContextValue;
  private rendered = false;
  private settle?: ReturnType<typeof setTimeout>;

  constructor(
    private readonly root: Root,
    private readonly screens: ScreenEntry[],
    private readonly wrapper: AppConfig['wrapper'],
  ) {}

  async render({ screenId, url, state, store }: RenderParams): Promise<RenderResult> {
    if (this.rendered) throw new BridgeError('already_rendered', 'a WebView shows one screen');
    const receivedAt = now();
    hydrateStore(store);
    const { pathname, searchParams } = new URL(url, 'https://mnwui.invalid');
    const match = matchRoute(this.screens, pathname);
    if (!match) throw new BridgeError('route_not_found', url);

    const { default: screen } = await match.route.load();
    const Skeleton = screen.skeleton;
    const fallback = Skeleton && setTimeout(() => {
      flushSync(() => this.root.render(<Skeleton />));
      emit('screen.fallback', {});
    }, FALLBACK_DELAY);
    let data: LoaderData;
    try {
      data = await load(await screen.loader?.({ url, params: match.params, query: searchParams }));
    } catch (error) {
      if (Skeleton) flushSync(() => this.root.render(null));
      throw new BridgeError('loader_failed', error instanceof Error ? error.message : String(error));
    } finally {
      clearTimeout(fallback);
    }

    this.context = {
      route: { screenId, url, pattern: match.route.pattern, params: match.params, query: searchParams },
      data,
      state: state ?? { scrollY: 0, values: {}, fields: {} },
      options: match.route.options ?? {},
      stateChanged: () => this.stateChanged(),
    };
    let failure: Error | undefined;
    const Content = screen.component;
    const Wrapper = this.wrapper ?? (({ children }: { children: ReactNode }) => children);
    flushSync(() => this.root.render(
      <Boundary onError={(error) => { if (this.rendered) reportFailure(error); else failure = error; }}>
        <QueryClientProvider client={queryClient}>
          <ScreenContext value={this.context!}>
            <Wrapper><Content /></Wrapper>
          </ScreenContext>
        </QueryClientProvider>
      </Boundary>,
    ));
    if (failure) {
      flushSync(() => this.root.render(null));
      throw new BridgeError('render_failed', failure.message);
    }
    this.rendered = true;
    const committedAt = now();
    if (state) {
      restoreFields(state.fields);
      window.scrollTo(0, state.scrollY);
    }
    const frameVia = await presentedFrame();
    const result: RenderResult = { url, receivedAt, committedAt, readyAt: now(), frameVia };
    emit('screen.ready', result);
    addEventListener('scroll', () => this.stateChanged(), { passive: true });
    addEventListener('input', () => this.stateChanged(), { passive: true });
    return result;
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
    this.settle = setTimeout(() => emit('screen.state', this.captureState()), STATE_SETTLE);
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
    const timer = setTimeout(done, FRAME_TIMEOUT, 'timeout');
    painted.port1.onmessage = () => done('raf');
    requestAnimationFrame(() => painted.port2.postMessage(null));
  });
}

const toPayload = (error: unknown) =>
  (error instanceof Error ? { message: error.message, stack: error.stack } : { message: String(error) });
const reportFailure = (error: unknown) => emit('screen.failed', toPayload(error));
const reportError = (error: unknown) => emit('runtime.error', toPayload(error));

class Boundary extends Component<{ children: ReactNode; onError(error: Error): void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error) { this.props.onError(error); }
  render() { return this.state.failed ? null : this.props.children; }
}
