import {
  BridgeError, matchRoute,
  type Envelope, type Json, type Manifest, type NativeEvents, type NativeTopic, type OpenParams, type Presentation, type ScreenOptions, type ScreenState,
} from '@mnwui/bridge';
import type { BrowserContext, Page, Route, TestInfo } from '@playwright/test';
import { answerApi, hasBody, missing } from './api.ts';
import { Device, findButton, type NativeCall, type Receiver } from './device.ts';
import type { Situation } from './situation.ts';

export * from './index.ts';
export type { NativeCall } from './device.ts';

export interface AppSituation extends Situation {
  /** Names the app registers in `nativeScreens`. Their routes open an empty page. */
  nativeScreens?: string[];
}

/** How long a new screen may keep the old one in view. */
const READY_TIMEOUT = 500;
const DEFAULT_TIMEOUT = 5_000;

class Screen implements Receiver {
  page?: Page;
  /** Set while the page can take events. */
  drawn = false;
  failure?: { code: string; message: string };
  options: ScreenOptions = {};
  guarded = false;
  result?: Json;
  /** What the screen gets back when it is drawn again. */
  state?: ScreenState;
  readonly pending = new Map<string, (reply: Envelope) => void>();
  private queue: Envelope[] = [];

  constructor(readonly id: string, readonly url: string, readonly presentation: Presentation, readonly openerId?: string) {}

  /** Kept until the screen is drawn, as the shell does for one that is hibernated. */
  deliver(topic: NativeTopic, payload: unknown): void {
    const event: Envelope = { v: 1, kind: 'event', topic, payload };
    if (this.drawn) void this.post(event);
    else this.queue.push(event);
  }
  send<T extends NativeTopic>(topic: T, payload: NativeEvents[T]): void {
    if (this.drawn) void this.post({ v: 1, kind: 'event', topic, payload });
  }
  flush(): void {
    for (const event of this.queue.splice(0)) void this.post(event);
  }
  async post(envelope: Envelope): Promise<void> {
    const { page } = this;
    // A page may close while something is on its way to it.
    await page?.evaluate((data) => (window as any).mnwuiBridge.onmessage({ data }), JSON.stringify(envelope))
      .catch((error) => { if (!page.isClosed() && this.page === page) throw error; });
  }
}

/**
 * Plays the native shell in the browser of Playwright. As in the app, each screen is a page of its
 * own that starts at `/` and is told what to draw; the app only has to be built or served by Vite.
 */
export class TestApp {
  /** Links that left the app. */
  readonly external: string[] = [];
  /** Exceptions, failed screens and requests without a reply. */
  readonly errors: string[] = [];
  private readonly context: BrowserContext;
  private readonly origin: string;
  private device!: Device;
  private manifest: Pick<Manifest, 'tabs' | 'routes'> = { tabs: [], routes: [] };
  private nativeScreens: string[] = [];
  private tabs: Screen[][] = [];
  private tab = 0;
  private modals: Screen[][] = [];
  private focused?: Screen;
  private readonly opening = new Set<Screen[]>();
  private seq = 0;

  constructor(context: BrowserContext, origin: string) {
    this.context = context;
    this.origin = origin;
  }

  /** Launches the app at `url`, with the first tab below it when it is not a tab itself. */
  async start(url = '/', { nativeScreens = [], ...situation }: AppSituation = {}): Promise<Page> {
    if (this.device) throw new Error('The app has been started. Use change() for a new situation');
    this.nativeScreens = nativeScreens;
    this.device = new Device(situation, () => [...this.tabs, ...this.modals].flat());
    const response = await this.context.request.get(new URL('/mnwui.json', this.origin).href);
    // A server may answer an unknown path with the page.
    if (response.ok()) this.manifest = await response.json().catch(() => this.manifest);
    const { tabs } = this.manifest;
    this.tabs = (tabs.length ? tabs : [{ url }]).map((tab) => [this.create(tab.url, 'tab-root')]);
    const index = tabs.length ? this.tabOf(url) : 0;
    if (index >= 0) this.tab = index;
    else {
      const presentation = this.routeOf(url)?.presentation ?? 'push';
      const screen = this.create(url, presentation);
      if (presentation === 'modal' || presentation === 'sheet') this.modals.push([screen]);
      else this.tabs[0].push(screen);
    }
    await this.refocus();
    return this.screen;
  }

  /** The page of the visible screen. It changes when a screen opens or closes: see `waitForScreen`. */
  get screen(): Page {
    const { page, url } = this.top;
    if (!page) throw new Error(`${url} is not drawn yet`);
    return page;
  }

  /** Waits until a screen is on top and returns its page. */
  async waitForScreen(url: string | RegExp, { timeout = DEFAULT_TIMEOUT } = {}): Promise<Page> {
    const isThere = () => {
      const { top } = this;
      return top === this.focused && top.page && (typeof url === 'string' ? top.url === url : url.test(top.url));
    };
    for (const end = Date.now() + timeout; !isThere();) {
      if (Date.now() > end) throw new Error(`${url} did not open. Open screens: ${this.urls.join(' > ')}${this.errors.length ? `\n${this.errors.join('\n')}` : ''}`);
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    return this.screen;
  }

  /** The screens of the current tab and the modals over it, the visible one last. */
  get urls(): string[] { return [...this.tabs[this.tab], ...this.modals.flat()].map((screen) => screen.url); }
  /** The bar of the visible screen. */
  get options(): ScreenOptions { return this.top.options; }
  get title(): string | undefined { return this.top.options.title; }
  /** Set while the visible screen shows the shell's error view. */
  get failure(): { code: string; message: string } | undefined { return this.top.failure; }

  /** Everything the screens asked of the shell, or only the parameters of one method: `calls('ui.alert')`. */
  calls(): NativeCall[];
  calls(method: string): any[];
  calls(method?: string): unknown[] {
    return method ? this.device.calls.filter((call) => call.method === method).map((call) => call.params) : this.device.calls;
  }

  /** Changes the situation from here on: `change({ api: { 'GET /items': offline } })`. */
  async change(situation: Situation): Promise<void> {
    const wasOnline = this.device.online;
    this.device.change(situation);
    // The shell loads a failed screen again once there is a connection.
    if (!wasOnline && this.device.online && this.failure) await this.retry();
  }

  /**
   * Presses a button in the bar, found by its title or label. `item` chooses from its menu.
   * Waits for the button to be there and enabled, because the page sets the bar in its own time.
   */
  async press(button: string, item?: string, { timeout = DEFAULT_TIMEOUT } = {}): Promise<void> {
    for (const end = Date.now() + timeout; ;) {
      try {
        return this.top.send('screen.buttonPress', findButton(this.options, button, item));
      } catch (error) {
        if (Date.now() > end) throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  }

  /** The back button or the swipe. False when it did not leave the screen. */
  async back(): Promise<boolean> {
    const { top } = this;
    if (top === this.tabs[this.tab][0]) return false;
    if (top.guarded && top.drawn && !((await this.request(top, 'confirmBack')) as { allow: boolean }).allow) return false;
    await this.close(top);
    return true;
  }

  async pullToRefresh(): Promise<void> { await this.request(this.top, 'refresh'); }

  /** The retry button of the shell's error view. */
  async retry(): Promise<void> {
    const { top } = this;
    await this.free(top);
    this.focused = undefined;
    await this.refocus();
  }

  /** Taps a tab, by its title or id. */
  async switchTab(tab: string): Promise<Page> {
    await this.selectTab(this.tabAt(tab));
    return this.screen;
  }

  /** Another app or a notification opens a link: `myapp://items/1` or `https://example.com/items/1`. */
  async openLink(link: string): Promise<Page> {
    const [, scheme, host, path] = link.match(/^([a-z][a-z0-9+.-]*):\/\/([^/?#]*)(.*)$/i) ?? [];
    const url = !scheme ? link : /^https?$/.test(scheme) ? path || '/' : `/${host}${path}`;
    await this.open({ url }, undefined, false);
    this.top.deliver('app.deepLink', { url: link });
    return this.screen;
  }

  /** The user leaves the app and comes back. */
  leaveApp(): void {
    this.device.broadcast('app.state', { state: 'inactive' });
    this.device.broadcast('app.state', { state: 'background' });
  }
  returnToApp(): void { this.device.broadcast('app.state', { state: 'active' }); }

  /** Frees the screens out of view, as the shell does when memory is short. They are drawn again on return. */
  async hibernate(): Promise<void> {
    this.device.broadcast('app.memoryWarning', {});
    await Promise.all([...this.tabs, ...this.modals].flat().filter((screen) => screen !== this.top && screen.drawn).map(async (screen) => {
      screen.state = await this.request(screen, 'captureState') as ScreenState;
      await this.free(screen);
    }));
  }

  /** Sends any event of the shell to the visible screen. */
  send<T extends NativeTopic>(topic: T, payload: NativeEvents[T]): void { this.top.send(topic, payload); }

  // ---- Stacks, by the rules of Shell.swift and Shell.kt ----

  private get stack(): Screen[] { return this.modals.at(-1) ?? this.tabs[this.tab]; }
  private get top(): Screen {
    if (!this.device) throw new Error('Call app.start() first');
    return this.stack.at(-1)!;
  }
  private routeOf(url: string) { return matchRoute(this.manifest.routes, pathOf(url))?.route; }
  private tabAt(name: string): number {
    const index = this.manifest.tabs.findIndex(({ id, title }) => id === name || title === name);
    if (index < 0) throw new BridgeError('bad_params', `no tab ${name}`);
    return index;
  }
  private tabOf(url: string): number { return this.manifest.tabs.findIndex((tab) => pathOf(tab.url) === pathOf(url)); }
  private stackOf(screen: Screen): Screen[] | undefined { return [...this.tabs, ...this.modals].find((stack) => stack.includes(screen)); }

  private create(url: string, presentation: Presentation, openerId?: string, id = `s${++this.seq}`): Screen {
    const screen = new Screen(id, url, presentation, openerId);
    screen.options = { ...this.routeOf(url)?.options };
    return screen;
  }

  private async open({ url, presentation: wanted }: OpenParams, opener: Screen | undefined, forcePresent: boolean): Promise<{ screenId?: string }> {
    let presentation = wanted ?? this.routeOf(url)?.presentation ?? 'push';
    if (forcePresent && (presentation === 'push' || presentation === 'tab-root')) presentation = 'modal';
    if (/^[a-z][a-z0-9+.-]*:/i.test(url) || presentation === 'external') {
      this.external.push(url);
      return {};
    }
    if (presentation === 'tab-root' && this.tabOf(url) >= 0) {
      await this.selectTab(this.tabOf(url));
      return {};
    }
    const stack = (opener && this.stackOf(opener)) ?? this.stack;
    // A second tap while the first one is opening its screen.
    if (this.opening.has(stack)) return {};
    this.opening.add(stack);
    try {
      const screen = this.create(url, presentation, opener?.id);
      await this.draw(screen);
      if (opener && !this.stackOf(opener)) {
        await this.free(screen);
        return {};
      }
      if (presentation === 'modal' || presentation === 'sheet') this.modals.push([screen]);
      else stack.push(screen);
      await this.refocus();
      return { screenId: screen.id };
    } finally {
      this.opening.delete(stack);
    }
  }

  private async replace(screen: Screen, url: string): Promise<{ screenId: string }> {
    const stack = this.stackOf(screen);
    if (stack?.at(-1) !== screen) throw new BridgeError('not_visible', 'only the top screen can be replaced');
    const next = this.create(url, screen.presentation, screen.openerId, screen.id);
    await this.draw(next);
    stack[stack.length - 1] = next;
    this.freeSoon(screen);
    await this.refocus();
    return { screenId: next.id };
  }

  /** Closes the top screen of a stack, and the modal with its last one. */
  private async close(screen: Screen, result?: Json): Promise<void> {
    if (result !== undefined) screen.result = result;
    const stack = this.stackOf(screen);
    if (stack?.at(-1) !== screen) return;
    if (stack.length > 1) await this.didClose([stack.pop()!]);
    else await this.dismiss(screen, result);
  }

  private async dismiss(screen: Screen, result?: Json): Promise<void> {
    const stack = this.stackOf(screen)!;
    const index = this.modals.indexOf(stack);
    if (index < 0) {
      if (stack.length > 1) await this.close(screen, result);
      return;
    }
    if (result !== undefined) stack[0].result = result;
    await this.didClose(this.modals.splice(index).reverse().flat());
  }

  private async selectTab(index: number): Promise<void> {
    const closed = this.modals.splice(0).flat();
    this.tab = index;
    await this.didClose(closed);
  }

  private async didClose(closed: Screen[]): Promise<void> {
    closed.forEach((screen) => this.freeSoon(screen));
    const open = [...this.tabs, ...this.modals].flat();
    for (const { id, url, openerId, result } of closed) {
      open.find((screen) => screen.id === openerId)?.deliver('navigation.result', { screenId: id, url, result });
    }
    await this.refocus();
  }

  /** Draws the visible screen if it has to be, and tells who comes and goes. */
  private async refocus(): Promise<void> {
    const { top, focused } = this;
    if (top === focused) return;
    if (focused && this.stackOf(focused)) {
      focused.send('screen.blur', {});
      // A sheet leaves part of the screen below in view.
      if (!this.modals.at(-1)?.includes(top)) focused.send('screen.disappear', {});
    }
    if (!top.page) await this.draw(top);
    if (top !== this.top) return;
    await top.page!.bringToFront();
    top.deliver('screen.appear', {});
    top.deliver('screen.focus', {});
    this.focused = top;
  }

  // ---- Pages ----

  /** Loads a page and resolves when the screen is drawn or has failed, or when the user would see it anyway. */
  private async draw(screen: Screen): Promise<void> {
    const page = screen.page = await this.context.newPage();
    const native = this.routeOf(screen.url)?.native;
    if (native && this.nativeScreens.includes(native)) return void await page.setContent(`<h1>${native}</h1>`);

    const ready = signal();
    const visible = signal();
    // The browser and the runtime both report a rejection without a handler, and each of them some errors alone.
    const seen = { page: [] as string[], runtime: [] as string[] };
    const report = (by: 'page' | 'runtime', message: string) => {
      const count = (list: string[]) => list.filter((other) => other === message).length;
      seen[by].push(message);
      if (count(seen[by]) > count(seen[by === 'page' ? 'runtime' : 'page'])) this.errors.push(message);
    };
    page.on('pageerror', (error) => report('page', error.message));
    await page.exposeFunction('__mnwuiToShell', async (text: string) => {
      const envelope = JSON.parse(text) as Envelope;
      if (envelope.kind === 'result') {
        screen.pending.get(envelope.id)?.(envelope);
        screen.pending.delete(envelope.id);
      } else if (envelope.kind === 'event') {
        if (envelope.topic === 'runtime.ready') ready.resolve();
        if (envelope.topic === 'screen.fallback') visible.resolve();
        if (envelope.topic === 'runtime.error') report('runtime', (envelope.payload as { message: string }).message);
        if (envelope.topic === 'screen.failed') this.fail(screen, { code: 'screen_failed', message: (envelope.payload as { message: string }).message });
      } else {
        await screen.post(await this.reply(screen, envelope));
      }
    });
    await page.addInitScript((info: string) => {
      const bridge = { onmessage: null, postMessage: (message: string) => void (window as any).__mnwuiToShell(message) };
      Object.assign(window, { __MNWUI_SHELL__: JSON.parse(info), mnwuiBridge: bridge });
    }, JSON.stringify(this.device.info));
    await page.route('**/*', (route) => this.route(route));
    await page.goto(this.origin);
    await ready.promise;
    const { id: screenId, url, presentation, state } = screen;
    const drawn = this.request(screen, 'render', { screenId, url, presentation, store: this.device.store, online: this.device.online, ...(state && { state }) }).then(
      () => { screen.drawn = true; screen.flush(); },
      (error: BridgeError) => this.fail(screen, { code: error.code, message: error.message }),
    );
    // A loader without a skeleton keeps the old screen for as long as the shell's own timeout.
    let timer: ReturnType<typeof setTimeout>;
    await Promise.race([drawn, visible.promise, new Promise((resolve) => { timer = setTimeout(resolve, READY_TIMEOUT); })]);
    clearTimeout(timer!);
  }

  private fail(screen: Screen, failure: { code: string; message: string }): void {
    screen.failure = failure;
    this.errors.push(`${screen.url}: ${failure.code} ${failure.message}`);
  }

  private async free(screen: Screen): Promise<void> {
    const { page } = screen;
    screen.page = undefined;
    screen.drawn = false;
    screen.failure = undefined;
    await page?.close();
  }

  /** After the answer that the page may still wait for. */
  private freeSoon(screen: Screen): void {
    screen.drawn = false;
    setTimeout(() => { void this.free(screen); });
  }

  /** Calls the web side, for example `screen.confirmBack`. */
  private async request(screen: Screen, method: string, params: unknown = {}): Promise<unknown> {
    const id = `n${++this.seq}`;
    const reply = new Promise<Envelope>((resolve) => screen.pending.set(id, resolve));
    await screen.post({ v: 1, kind: 'call', id, module: 'screen', method, params });
    const result = await reply;
    if (result.kind !== 'result') throw new Error('not a result');
    if (!result.ok) throw new BridgeError(result.error.code, result.error.message);
    return result.value;
  }

  private async reply(screen: Screen, { id, module, method, params }: Extract<Envelope, { kind: 'call' }>): Promise<Envelope> {
    try {
      const value = await this.device.answer(screen, `${module}.${method}`, params, (name, p) => this.navigate(screen, name, p));
      if (module === 'screen') Object.assign(screen.options, params);
      return { v: 1, kind: 'result', id, ok: true, value: value ?? {} };
    } catch (error) {
      const code = error instanceof BridgeError ? error.code : 'native_error';
      return { v: 1, kind: 'result', id, ok: false, error: { code, message: error instanceof Error ? error.message : String(error) } };
    }
  }

  private navigate(screen: Screen, method: string, params: any): unknown {
    switch (method) {
      case 'push': return this.open(params, screen, false);
      case 'present': return this.open(params, screen, true);
      case 'replace': return this.replace(screen, params.url);
      case 'pop': return this.close(screen, params.result);
      case 'dismiss': return this.dismiss(screen, params.result);
      case 'popToRoot': return this.didClose(this.stackOf(screen)?.splice(1).reverse() ?? []);
      case 'setResult': screen.result = params.result; return undefined;
      case 'setBackGuard': screen.guarded = params.enabled; return undefined;
      case 'switchTab': return this.switchTab(params.id).then(() => undefined);
      case 'setTabBadge': this.tabAt(params.id); return undefined;
      // The shell draws the screen ahead, which only makes it faster.
      case 'prepare': return undefined;
      default: throw new BridgeError('not_found', `navigation.${method}`);
    }
  }

  private async route(route: Route): Promise<void> {
    const request = route.request();
    const { api, online } = this.device;
    if (!['fetch', 'xhr'].includes(request.resourceType())) return route.fallback();
    if (!online) return route.abort('internetdisconnected');
    if (!api) return route.fallback();
    const [method, url, headers] = [request.method(), request.url(), request.headers()];
    const cors = {
      'access-control-allow-origin': headers.origin ?? '*',
      'access-control-allow-credentials': 'true',
      'access-control-expose-headers': '*',
    };
    const answer = await answerApi(api, { method, url, headers, body: request.postData() });
    // The page may have closed while the reply was slow.
    const finish = () => {
      if (answer === 'passThrough') return route.fallback();
      if (!answer) this.errors.push(missing(method, url));
      if (!answer || answer === 'offline') return route.abort('internetdisconnected');
      return route.fulfill({
        status: answer.status, headers: cors, contentType: 'application/json',
        body: hasBody(answer.status) && answer.body !== undefined ? JSON.stringify(answer.body) : '',
      });
    };
    await finish().catch((error) => { if (!request.frame().page().isClosed()) throw error; });
  }
}

function signal(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  return { promise: new Promise<void>((done) => { resolve = done; }), resolve };
}

const pathOf = (url: string) => new URL(url, 'https://mnwui.invalid').pathname;

export interface MnwuiFixtures {
  app: TestApp;
}

/** `export const test = base.extend<MnwuiFixtures>(mnwui)` */
export const mnwui = {
  app: async ({ context, baseURL }: { context: BrowserContext; baseURL: string | undefined }, use: (app: TestApp) => Promise<void>, info: TestInfo): Promise<void> => {
    if (!baseURL) throw new Error('Set `use.baseURL` in playwright.config.ts to where Vite serves the app');
    const app = new TestApp(context, baseURL);
    await use(app);
    if (info.status !== info.expectedStatus && app.errors.length) console.error(`${info.title}: the app reported\n  ${app.errors.join('\n  ')}`);
  },
};
