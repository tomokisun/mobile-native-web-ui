import type { BrowserContext, Page } from '@playwright/test';

type Envelope = { v: 1; kind: string; id?: string; module?: string; method?: string; topic?: string; params?: any; payload?: any; ok?: boolean; value?: unknown; error?: { code: string; message: string } };

/**
 * Plays the native shell in Chromium, over the transport of the Android one: every screen is a page
 * of its own that waits at `/` until it is told what to draw. The browser shell of the SDK would hide
 * what differs in an app, because there each screen really is at its URL.
 */
export class NativeShell {
  /** The open screens, the visible one last. */
  readonly stack: Page[] = [];
  /** Every URL that was opened, oldest first. */
  readonly urls: string[] = [];
  readonly calls: { method: string; params: any }[] = [];
  readonly events: { topic: string; payload: any }[] = [];
  readonly errors: string[] = [];
  /** The last state a screen reported, which the native shell keeps to open it again. */
  state: unknown;
  private readonly store: Record<string, unknown> = {};
  private readonly context: BrowserContext;
  private readonly origin: string;
  private readonly platform: 'ios' | 'android';
  private nextId = 0;

  constructor(context: BrowserContext, origin: string, platform: 'ios' | 'android' = 'android') {
    this.platform = platform;
    this.context = context;
    this.origin = origin;
  }

  get top(): Page { return this.stack.at(-1)!; }

  /** Opens a screen over the current one, as `push` does. */
  async open(url: string, { replaced, state }: { replaced?: Page; state?: unknown } = {}): Promise<Page> {
    const page = await this.context.newPage();
    const ready = Promise.withResolvers<void>();
    let drawn = Promise.withResolvers<Envelope>();
    let isDrawn = false;
    const draw = async () => {
      drawn = Promise.withResolvers<Envelope>();
      const screenId = `s${++this.nextId}`;
      await this.post(page, { v: 1, kind: 'call', id: screenId, module: 'screen', method: 'render', params: { screenId, url, presentation: 'push', store: this.store, state } });
      const result = await drawn.promise;
      if (!result.ok) throw new Error(`${url}: ${result.error!.code} ${result.error!.message}`);
    };
    page.on('pageerror', (error) => this.errors.push(error.message));
    page.on('console', (message) => {
      // WebKit does not know this key of the viewport, which is for Android.
      if (message.type() === 'error' && !message.text().includes('"interactive-widget" not recognized')) this.errors.push(message.text());
    });
    await page.exposeFunction('__toShell', async (text: string) => {
      const envelope = JSON.parse(text) as Envelope;
      if (envelope.kind === 'result') return drawn.resolve(envelope);
      if (envelope.kind === 'event') {
        this.events.push({ topic: envelope.topic!, payload: envelope.payload });
        if (envelope.topic === 'runtime.ready') {
          // A page that reloads itself gets its screen again.
          if (isDrawn) void draw();
          else ready.resolve();
        }
        if (envelope.topic === 'screen.state') this.state = envelope.payload;
        if (envelope.topic === 'runtime.error' || envelope.topic === 'screen.failed') this.errors.push(envelope.payload.message);
        return;
      }
      const { id } = envelope;
      const reply = await this.answer(page, `${envelope.module}.${envelope.method}`, envelope.params).then(
        (value): Envelope => ({ v: 1, kind: 'result', id, ok: true, value }),
        (error: Error): Envelope => ({ v: 1, kind: 'result', id, ok: false, error: { code: error.message, message: error.message } }),
      );
      if (!page.isClosed()) await this.post(page, reply);
    });
    await page.addInitScript((platform) => {
      const shell = { platform, sdkVersion: '0.1.0', appVersion: '1.0.0', osVersion: '15', capabilities: {} };
      const bridge = { onmessage: null, postMessage: (message: string) => void (window as any).__toShell(message) };
      Object.assign(window, { __MNWUI_SHELL__: shell, mnwuiBridge: bridge });
    }, this.platform);
    // A browser asks for it, a WebView does not.
    await page.route('**/favicon.ico', (route) => route.fulfill({ status: 204 }));
    await page.goto(this.origin);
    await ready.promise;
    await draw();
    isDrawn = true;
    // Like the native shells, the screen joins the stack once it is drawn.
    if (replaced) this.close(replaced);
    this.stack.push(page);
    this.urls.push(url);
    for (const topic of ['screen.appear', 'screen.focus']) await this.post(page, { v: 1, kind: 'event', topic, payload: {} });
    return page;
  }

  /** Goes back as the user does, without the page asking for it. */
  async back(): Promise<void> {
    this.close(this.top);
    for (const topic of ['screen.appear', 'screen.focus']) await this.post(this.top, { v: 1, kind: 'event', topic, payload: {} });
  }

  private close(page: Page): void {
    this.stack.splice(this.stack.indexOf(page), 1);
    // A native shell removes the page after the animation. The click that left the screen has ended by then too.
    setTimeout(() => void page.close(), 350);
  }

  private post(page: Page, envelope: Envelope): Promise<void> {
    // A page may close while an answer is on its way.
    return page.evaluate((data) => (window as any).mnwuiBridge.onmessage({ data }), JSON.stringify(envelope))
      .catch((error) => { if (!page.isClosed()) throw error; });
  }

  private async answer(page: Page, method: string, params: any): Promise<unknown> {
    this.calls.push({ method, params });
    switch (method) {
      case 'navigation.push':
      case 'navigation.present':
        await this.open(params.url);
        return { screenId: `s${this.nextId}` };
      case 'navigation.pop':
        this.close(page);
        return {};
      case 'navigation.replace':
        if (this.top !== page) throw new Error('not_visible');
        await this.open(params.url, { replaced: page });
        return { screenId: `s${this.nextId}` };
      case 'store.set':
        this.store[params.key] = params.value;
        await Promise.all(this.stack.filter((other) => other !== page)
          .map((other) => this.post(other, { v: 1, kind: 'event', topic: 'store.changed', payload: params })));
        return {};
      case 'session.getAccessToken':
        return { token: 'token-5678' };
      default:
        return {};
    }
  }
}
