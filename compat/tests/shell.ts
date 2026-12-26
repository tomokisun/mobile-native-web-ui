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
  readonly calls: { method: string; params: any }[] = [];
  readonly errors: string[] = [];
  private readonly store: Record<string, unknown> = {};
  private readonly context: BrowserContext;
  private readonly origin: string;
  private nextId = 0;

  constructor(context: BrowserContext, origin: string) {
    this.context = context;
    this.origin = origin;
  }

  get top(): Page { return this.stack.at(-1)!; }

  /** Opens a screen over the current one, as `push` does. */
  async open(url: string): Promise<Page> {
    const page = await this.context.newPage();
    const ready = Promise.withResolvers<void>();
    const drawn = Promise.withResolvers<Envelope>();
    page.on('pageerror', (error) => this.errors.push(error.message));
    page.on('console', (message) => { if (message.type() === 'error') this.errors.push(message.text()); });
    await page.exposeFunction('__toShell', async (text: string) => {
      const envelope = JSON.parse(text) as Envelope;
      if (envelope.kind === 'result') return drawn.resolve(envelope);
      if (envelope.kind === 'event') {
        if (envelope.topic === 'runtime.ready') ready.resolve();
        if (envelope.topic === 'runtime.error' || envelope.topic === 'screen.failed') this.errors.push(envelope.payload.message);
        return;
      }
      const value = await this.answer(page, `${envelope.module}.${envelope.method}`, envelope.params);
      await this.post(page, { v: 1, kind: 'result', id: envelope.id, ok: true, value: value ?? null });
    });
    await page.addInitScript(() => {
      const shell = { platform: 'android', sdkVersion: '0.1.0', appVersion: '1.0.0', osVersion: '15', capabilities: {} };
      const bridge = { onmessage: null, postMessage: (message: string) => void (window as any).__toShell(message) };
      Object.assign(window, { __MNWUI_SHELL__: shell, mnwuiBridge: bridge });
    });
    await page.goto(this.origin);
    await ready.promise;
    this.stack.push(page);
    const screenId = `s${++this.nextId}`;
    await this.post(page, { v: 1, kind: 'call', id: screenId, module: 'screen', method: 'render', params: { screenId, url, presentation: 'push', store: this.store } });
    const result = await drawn.promise;
    if (!result.ok) throw new Error(`${url}: ${result.error!.code} ${result.error!.message}`);
    return page;
  }

  private post(page: Page, envelope: Envelope): Promise<void> {
    return page.evaluate((data) => (window as any).mnwuiBridge.onmessage({ data }), JSON.stringify(envelope));
  }

  private async answer(page: Page, method: string, params: any): Promise<unknown> {
    this.calls.push({ method, params });
    switch (method) {
      case 'navigation.push':
      case 'navigation.present':
        await this.open(params.url);
        return { screenId: `s${this.nextId}` };
      case 'navigation.pop':
        this.stack.splice(this.stack.indexOf(page), 1);
        // After the answer, which the page still waits for.
        setTimeout(() => void page.close());
        return {};
      case 'store.set':
        this.store[params.key] = params.value;
        await Promise.all(this.stack.filter((other) => other !== page)
          .map((other) => this.post(other, { v: 1, kind: 'event', topic: 'store.changed', payload: params })));
        return {};
      default:
        return {};
    }
  }
}
