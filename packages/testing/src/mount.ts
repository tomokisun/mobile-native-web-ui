import {
  BridgeError, installShell, matchRoute, receive,
  type Json, type NativeEvents, type NativeTopic, type Presentation, type ScreenOptions, type ScreenState,
} from '@mnwui/bridge';
import { resetBridge } from '@mnwui/bridge/testing';
import { queryClient, startApp, type ScreenEntry, type Write } from '@mnwui/react';
import type { ReactNode } from 'react';
import { replaceFetch } from './api.ts';
import { Device, findButton, type NativeCall, type Receiver } from './device.ts';
import type { Situation } from './situation.ts';

export interface OpenedScreen {
  url: string;
  /** `external` for the in-app browser. */
  presentation?: Presentation;
}

export interface OpenScreenOptions extends Situation {
  /** What the app gives to `startApp`. */
  wrapper?: (props: { children: ReactNode }) => ReactNode;
  writes?: Write[];
  /** The screens of the app. Found through the Vite plugin when left out. */
  screens?: ScreenEntry[];
  /** What the screen saved before, for example in a hibernated app. */
  state?: Partial<ScreenState>;
}

type Batch = <T>(work: () => Promise<T>) => Promise<T>;

export interface MountSettings {
  /** Wraps everything that can change the screen, for `act`. */
  batch: Batch;
  onMissing: 'fail' | 'passThrough';
  onCall?: (call: NativeCall) => void;
  onChange?: () => void;
}

/**
 * One screen and the shell around it. A page has one bridge and one query cache, as a WebView does,
 * so screens it opens are only written down. Tests across screens belong in Playwright.
 */
export interface TestScreen {
  readonly url: string;
  /** Screens and pages this one opened, oldest first. */
  readonly opened: OpenedScreen[];
  /** Set once the screen asked to be closed. */
  readonly closed?: { result?: Json };
  /** Where the screen sent the user instead of itself. */
  readonly replacedBy?: string;
  /** What `screen.failed` and `runtime.error` reported. */
  readonly errors: string[];
  /** Everything the screen asked of the shell, or only the parameters of one method: `calls('ui.alert')`. */
  calls(): NativeCall[];
  calls(method: string): any[];
  /** The bar: title, buttons and the rest. */
  readonly options: ScreenOptions;
  readonly title: string | undefined;
  /** Presses a button in the bar, found by its title or label. `item` chooses from its menu. */
  press(button: string, item?: string): Promise<void>;
  /** The back button or the swipe. False when the screen's `onBack` kept the user. */
  back(): Promise<boolean>;
  pullToRefresh(): Promise<void>;
  /** The screen this one opened last closes, with a result if it has one. */
  closeOpened(result?: Json): Promise<void>;
  /** The user leaves the app and comes back. */
  leaveApp(): Promise<void>;
  returnToApp(): Promise<void>;
  /** Frees the screen and draws it again from what it saved, as the shell does when memory is short. */
  hibernate(): Promise<void>;
  /** Sends any event of the shell. */
  send<T extends NativeTopic>(topic: T, payload: NativeEvents[T]): Promise<void>;
  /** Changes the situation from here on: `change({ api: { 'GET /items': offline } })`. */
  change(situation: Situation): Promise<void>;
}

/** What `openScreen` and the stories use to put a `TestScreen` into the page and take it out again. */
export class MountedScreen implements TestScreen {
  readonly url: string;
  readonly opened: OpenedScreen[] = [];
  closed?: { result?: Json };
  replacedBy?: string;
  readonly errors: string[] = [];
  private readonly device: Device;
  private readonly settings: MountSettings;
  private readonly waiting: { id: string; url: string }[] = [];
  private result?: Json;
  private current: ScreenOptions = {};
  private guarded = false;
  private seq = 0;
  private readonly receiver: Receiver = { send: (topic, payload) => void receive({ v: 1, kind: 'event', topic, payload }) };
  private readonly setup: OpenScreenOptions;
  private stop?: () => void;

  constructor(url: string, options: OpenScreenOptions, settings: MountSettings) {
    this.url = url;
    this.setup = options;
    this.settings = settings;
    this.device = new Device(options, () => [this.receiver]);
    this.device.onCall = settings.onCall;
  }

  calls(): NativeCall[];
  calls(method: string): any[];
  calls(method?: string): unknown[] {
    return method ? this.device.calls.filter((call) => call.method === method).map((call) => call.params) : this.device.calls;
  }

  get options(): ScreenOptions { return this.current; }
  get title(): string | undefined { return this.current.title; }

  async press(button: string, item?: string): Promise<void> {
    await this.send('screen.buttonPress', findButton(this.current, button, item));
  }

  async back(): Promise<boolean> {
    if (this.guarded) {
      const { allow } = await this.request('confirmBack') as { allow: boolean };
      if (!allow) return false;
    }
    this.close(this.result);
    return true;
  }

  async pullToRefresh(): Promise<void> { await this.request('refresh'); }

  async closeOpened(result?: Json): Promise<void> {
    const screen = this.waiting.pop();
    if (!screen) throw new Error(`${this.url} has not opened a screen`);
    await this.settings.batch(async () => {
      this.receiver.send('screen.appear', {});
      this.receiver.send('navigation.result', { screenId: screen.id, url: screen.url, result });
      this.receiver.send('screen.focus', {});
    });
  }

  async leaveApp(): Promise<void> {
    await this.send('app.state', { state: 'inactive' });
    await this.send('app.state', { state: 'background' });
  }
  async returnToApp(): Promise<void> { await this.send('app.state', { state: 'active' }); }

  async hibernate(): Promise<void> {
    const state = await this.request('captureState') as ScreenState;
    this.unmount();
    await this.mount(state);
  }

  send<T extends NativeTopic>(topic: T, payload: NativeEvents[T]): Promise<void> {
    return this.settings.batch(async () => this.receiver.send(topic, payload));
  }

  change(situation: Situation): Promise<void> {
    return this.settings.batch(async () => this.device.change(situation));
  }

  async mount(state = this.setup.state): Promise<void> {
    const { wrapper, writes } = this.setup;
    const screens = this.setup.screens ?? (await import('virtual:mnwui/screens')).screens;
    this.current = { ...matchRoute(screens, new URL(this.url, 'https://mnwui.invalid').pathname)?.route.options };
    this.guarded = false;
    resetBridge();
    installShell({
      info: this.device.info,
      transport: {
        call: async ({ id, module, method, params }) => {
          try {
            // Through JSON, as on the real bridge.
            const value = await this.device.answer(this.receiver, `${module}.${method}`, copy(params), (name, p) => this.navigate(name, p));
            if (module === 'screen') Object.assign(this.current, copy(params));
            this.settings.onChange?.();
            return { v: 1, kind: 'result', id, ok: true, value: copy(value) };
          } catch (error) {
            const code = error instanceof BridgeError ? error.code : 'native_error';
            return { v: 1, kind: 'result', id, ok: false, error: { code, message: error instanceof Error ? error.message : String(error) } };
          }
        },
        post: (envelope) => {
          if (envelope.kind !== 'event') return;
          if (envelope.topic === 'screen.failed' || envelope.topic === 'runtime.error') this.errors.push((envelope.payload as { message: string }).message);
        },
      },
    });
    const restoreFetch = replaceFetch(this.device, this.settings.onMissing);
    let stopApp = () => {};
    this.stop = () => {
      stopApp();
      restoreFetch();
      // These outlive the screen in this page: the query cache, the token and the shared state.
      queryClient.clear();
      this.receiver.send('session.changed', { loggedIn: false });
      for (const key of Object.keys(this.device.store)) this.receiver.send('store.changed', { key, value: null });
      resetBridge();
    };
    try {
      await this.settings.batch(async () => {
        stopApp = await startApp({ screens, wrapper, writes });
        await this.request('render', {
          screenId: 'test', url: this.url, presentation: 'push', store: copy(this.device.store), online: this.device.online,
          ...(state && { state: { scrollY: 0, values: {}, fields: {}, ...state } }),
        });
        this.receiver.send('screen.appear', {});
        this.receiver.send('screen.focus', {});
      });
    } catch (error) {
      this.unmount();
      throw error;
    }
  }

  unmount(): void {
    this.stop?.();
    this.stop = undefined;
  }

  private request(method: string, params: unknown = {}): Promise<unknown> {
    return this.settings.batch(async () => {
      const reply = await receive({ v: 1, kind: 'call', id: `n${++this.seq}`, module: 'screen', method, params });
      if (!reply!.ok) throw new BridgeError(reply!.error.code, reply!.error.message);
      return reply!.value;
    });
  }

  private close(result?: Json): void {
    this.closed ??= result === undefined ? {} : { result };
  }

  private navigate(method: string, params: any): unknown {
    switch (method) {
      case 'push':
      case 'present': {
        const { url, presentation } = params;
        const isExternal = /^[a-z][a-z0-9+.-]*:/i.test(url) || presentation === 'external';
        this.opened.push({ url, ...(isExternal ? { presentation: 'external' } : (presentation || method === 'present') && { presentation: presentation ?? 'modal' }) });
        if (isExternal) return {};
        const id = `opened${this.opened.length}`;
        this.waiting.push({ id, url });
        this.receiver.send('screen.blur', {});
        this.receiver.send('screen.disappear', {});
        return { screenId: id };
      }
      case 'replace': this.replacedBy = params.url; return {};
      case 'setResult': this.result = params.result; return {};
      case 'setBackGuard': this.guarded = params.enabled; return {};
      case 'pop':
      case 'dismiss': return void this.close(params.result ?? this.result);
      case 'popToRoot': return void this.close(this.result);
      default: return {};
    }
  }
}

const copy = <T>(value: T): T => (value === undefined ? value : JSON.parse(JSON.stringify(value)));
