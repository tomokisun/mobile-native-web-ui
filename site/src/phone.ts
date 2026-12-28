import { contractCapabilities, matchRoute, type BarButton, type Envelope, type Json, type Manifest, type ManifestRoute, type MenuItem, type OpenParams, type Presentation, type QueryEntry, type ScreenOptions, type ScreenState } from '@mnwui/bridge';
import { icon } from './icons.ts';

export type Platform = 'ios' | 'android';
type Kind = 'root' | 'modal' | 'sheet';
type Stack = { kind: Kind; screens: Screen[] };

const READY_TIMEOUT = 150;
const TRANSITION = 350;
const FRAME = 'samples.html';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', props: Partial<HTMLElementTagNameMap[K]> = {}): HTMLElementTagNameMap[K] {
  return Object.assign(document.createElement(tag), { className, ...props });
}
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** One page that shows one screen, as a WebView does in the app. */
class Screen {
  readonly el = el('section', 'screen');
  readonly bar = el('header', 'bar');
  readonly frame = el('iframe');
  readonly started: Promise<void>;
  readonly drawn: Promise<void>;
  id = '';
  url = '';
  route?: ManifestRoute;
  options: ScreenOptions = {};
  opener?: Screen;
  result?: Json;
  guarded = false;
  scrolled = false;
  private start!: () => void;
  private draw!: () => void;
  private seq = 0;
  private readonly waiting = new Map<string, { resolve(value: any): void; reject(error: Error): void }>();

  constructor(private readonly phone: Phone) {
    this.started = new Promise((resolve) => { this.start = resolve; });
    this.drawn = new Promise((resolve) => { this.draw = resolve; });
    this.frame.name = JSON.stringify({ platform: phone.platform, sdkVersion: '0.1.0', appVersion: '1.0.0', osVersion: '', capabilities: phone.capabilities });
    this.frame.src = FRAME;
    this.frame.title = '見本の画面';
    this.el.dataset.state = 'spare';
    this.el.inert = true;
    this.el.append(this.bar, this.frame);
  }

  post(envelope: Envelope): void {
    this.frame.contentWindow?.postMessage({ mnwui: JSON.stringify(envelope) }, '*');
  }

  send(topic: string, payload: unknown = {}): void {
    this.post({ v: 1, kind: 'event', topic, payload } as Envelope);
  }

  call<T = unknown>(method: string, params: unknown = {}): Promise<T> {
    const id = `n${++this.seq}`;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      this.post({ v: 1, kind: 'call', id, module: 'screen', method, params } as Envelope);
    });
  }

  async receive(envelope: Envelope): Promise<void> {
    if (envelope.kind === 'result') {
      const call = this.waiting.get(envelope.id);
      this.waiting.delete(envelope.id);
      if (envelope.ok) call?.resolve(envelope.value);
      else call?.reject(new Error(envelope.error.message));
    } else if (envelope.kind === 'event') {
      if (envelope.topic === 'runtime.ready') this.start();
      if (envelope.topic === 'screen.ready' || envelope.topic === 'screen.fallback') this.draw();
      if (envelope.topic === 'screen.state') this.phone.scrolled(this, (envelope.payload as ScreenState).scrollY > 8);
    } else {
      const { id, module, method, params } = envelope;
      try {
        this.post({ v: 1, kind: 'result', id, ok: true, value: (await this.phone.answer(this, `${module}.${method}`, params)) ?? {} } as Envelope);
      } catch (error) {
        const code = error instanceof Error ? error.message : String(error);
        this.post({ v: 1, kind: 'result', id, ok: false, error: { code, message: code } } as Envelope);
      }
    }
  }
}

/** Plays the native shell on a web page: bars, stacks, tabs, sheets and dialogs around real SDK screens. */
export class Phone {
  readonly capabilities = contractCapabilities;
  private readonly view = el('div', 'view');
  private readonly tabs = el('nav', 'tabs');
  private readonly scrim = el('div', 'scrim');
  private readonly refreshButton = el('button', '', { type: 'button', textContent: '引っ張って更新' });
  private stacks: Stack[] = [];
  private roots = new Map<string, Stack>();
  private spare?: Screen;
  private screens = new Set<Screen>();
  private store: Record<string, Json> = {};
  private queries = new Map<string, QueryEntry>();
  private storage = new Map<string, string>();
  private permissions = new Map<string, 'granted' | 'denied'>();
  private loggedIn = false;
  private seq = 0;
  private opening = false;
  private readonly tabItems: Manifest['tabs'];

  constructor(
    private readonly root: HTMLElement,
    private readonly manifest: Manifest,
    private readonly startUrl: string,
    public platform: Platform,
    private readonly onPlatform: (platform: Platform) => void,
  ) {
    this.tabItems = manifest.tabs.some((tab) => tab.url === startUrl) ? manifest.tabs : [];
    this.scrim.onclick = () => void this.back(this.top);
    addEventListener('message', this.listen);
    this.drawControls();
    void this.restart();
  }

  dispose(): void {
    removeEventListener('message', this.listen);
    this.root.replaceChildren();
  }

  setPlatform(platform: Platform): void {
    if (platform === this.platform) return;
    this.platform = platform;
    void this.restart();
  }

  private listen = ({ data, source }: MessageEvent) => {
    const screen = [...this.screens].find((s) => s.frame.contentWindow === source);
    if (!screen) return;
    if (typeof data?.mnwui === 'string') void screen.receive(JSON.parse(data.mnwui) as Envelope);
    if (typeof data?.dark === 'boolean') this.view.dataset.scheme = data.dark ? 'dark' : 'light';
  };

  private get stack(): Stack { return this.stacks.at(-1)!; }
  private get top(): Screen { return this.stack.screens.at(-1)!; }

  private drawControls(): void {
    const body = el('div', 'phone');
    body.append(this.view);
    const controls = el('div', 'controls');
    const button = (label: string, onclick: () => void) => el('button', '', { type: 'button', textContent: label, onclick });
    const platforms = (['ios', 'android'] as const).map((platform) => {
      const choice = button(platform === 'ios' ? 'iOS' : 'Android', () => this.onPlatform(platform));
      choice.dataset.platform = platform;
      return choice;
    });
    const choices = el('div', 'choices');
    choices.setAttribute('role', 'group');
    choices.setAttribute('aria-label', 'OS');
    choices.append(...platforms);
    this.refreshButton.onclick = () => void this.refresh();
    controls.append(choices, this.refreshButton, button('休眠させて戻す', () => void this.hibernate()), button('最初から', () => void this.restart()));
    this.root.replaceChildren(body, controls);
  }

  private async restart(): Promise<void> {
    this.root.dataset.platform = this.platform;
    for (const choice of this.root.querySelectorAll<HTMLElement>('.choices button')) choice.setAttribute('aria-pressed', String(choice.dataset.platform === this.platform));
    this.screens.clear();
    this.store = {};
    this.queries.clear();
    this.storage.clear();
    this.permissions.clear();
    this.loggedIn = false;
    this.roots.clear();
    this.spare = undefined;
    this.opening = false;
    this.view.replaceChildren(this.scrim, this.tabs);
    const stack: Stack = { kind: 'root', screens: [] };
    this.stacks = [stack];
    this.roots.set(this.startUrl, stack);
    const screen = this.take();
    stack.screens = [screen];
    this.layout();
    await this.render(screen, this.startUrl);
    if (!this.screens.has(screen)) return;
    this.appear(screen);
    this.warm();
  }

  // ---- Screens ----

  private add(): Screen {
    const screen = new Screen(this);
    this.screens.add(screen);
    // A frame that moves in the document loads again, so it is put in place once.
    this.view.append(screen.el);
    return screen;
  }

  private warm(): void { this.spare ??= this.add(); }

  private take(): Screen {
    const screen = this.spare ?? this.add();
    this.spare = undefined;
    screen.id = `s${++this.seq}`;
    return screen;
  }

  private match(url: string): ManifestRoute | undefined {
    return matchRoute(this.manifest.routes, url.split(/[?#]/)[0])?.route;
  }

  /** Resolves when the screen has something to show, or when waiting longer would feel stuck. */
  private async render(screen: Screen, url: string, state?: ScreenState): Promise<void> {
    screen.url = url;
    screen.route = this.match(url);
    screen.options = { ...screen.route?.options };
    screen.el.dataset.loading = '';
    this.drawBar(screen);
    await screen.started;
    void screen.drawn.then(() => delete screen.el.dataset.loading);
    const presentation: Presentation = screen.route?.presentation ?? 'push';
    const done = screen.call('render', { screenId: screen.id, url, presentation, state, store: this.store }).catch((error: Error) => {
      delete screen.el.dataset.loading;
      void this.alert({ title: '画面を開けませんでした', message: error.message, items: [{ id: 'ok', title: 'OK' }] });
    });
    await Promise.race([done, screen.drawn, wait(READY_TIMEOUT)]);
  }

  private appear(screen: Screen): void {
    screen.send('screen.appear');
    screen.send('screen.focus');
  }

  private leave(screen?: Screen): void {
    screen?.send('screen.blur');
    screen?.send('screen.disappear');
  }

  private async open({ url, presentation }: OpenParams, opener: Screen, force = false): Promise<{ screenId?: string }> {
    const route = this.match(url);
    let how = presentation ?? route?.presentation ?? 'push';
    if (force && (how === 'push' || how === 'tab-root')) how = 'modal';
    if (how === 'external') { this.toast(`アプリ内ブラウザで ${url} を開きます`); return {}; }
    const tab = how === 'tab-root' && this.tabItems.find((t) => t.url === url);
    if (tab) { await this.switchTab(tab.id); return {}; }
    if (this.opening) return {};

    this.opening = true;
    const screen = this.take();
    screen.opener = opener;
    const isOver = how === 'modal' || how === 'sheet';
    const stack: Stack = isOver ? { kind: how as Kind, screens: [] } : this.stack;
    screen.el.dataset.kind = stack.kind;
    if (stack.kind === 'sheet') screen.el.dataset.detent = route?.options?.sheetDetents?.[0] ?? 'large';
    await this.render(screen, url);
    this.opening = false;
    if (!this.screens.has(screen)) return {};
    this.leave(this.top);
    stack.screens.push(screen);
    if (isOver) this.stacks.push(stack);
    this.drawBar(screen);
    screen.el.dataset.state = 'enter';
    screen.el.getBoundingClientRect();
    this.layout();
    this.appear(screen);
    setTimeout(() => { if (this.screens.has(screen)) this.warm(); }, TRANSITION);
    return { screenId: screen.id };
  }

  private close(closing: Screen[], result?: Json): void {
    for (const screen of closing) {
      const stack = this.stacks.find((s) => s.screens.includes(screen));
      if (!stack) continue;
      stack.screens = stack.screens.filter((s) => s !== screen);
      if (stack.screens.length === 0) this.stacks = this.stacks.filter((s) => s !== stack);
      screen.el.dataset.state = 'exit';
      screen.el.inert = true;
      setTimeout(() => { this.screens.delete(screen); screen.el.remove(); }, TRANSITION);
    }
    this.layout();
    this.appear(this.top);
    const last = closing[0];
    last?.opener?.send('navigation.result', { screenId: last.id, url: last.url, result: result ?? last.result });
  }

  private pop(screen: Screen, result?: Json): void {
    const stack = this.stacks.find((s) => s.screens.includes(screen));
    if (!stack) return;
    if (stack.screens[0] !== screen) this.close([screen], result);
    else if (stack.kind !== 'root') this.dismiss(screen, result);
  }

  private dismiss(screen: Screen, result?: Json): void {
    const stack = this.stacks.find((s) => s.screens.includes(screen));
    if (!stack) return;
    if (stack.kind === 'root') this.pop(screen, result);
    else this.close([...stack.screens], result);
  }

  /** The back button and the area outside a sheet ask the screen first. */
  private async back(screen: Screen): Promise<void> {
    if (screen.guarded && !(await screen.call<{ allow: boolean }>('confirmBack')).allow) return;
    this.pop(screen);
  }

  /** Puts a new page in the place of a screen. */
  private async swap(old: Screen, url: string, state?: ScreenState): Promise<Screen> {
    const next = this.take();
    if (state) next.id = old.id;
    next.opener = old.opener;
    Object.assign(next.el.dataset, { kind: old.el.dataset.kind ?? '', detent: old.el.dataset.detent ?? '' });
    await this.render(next, url, state);
    const stack = this.stacks.find((s) => s.screens.includes(old));
    if (!stack) return next;
    stack.screens = stack.screens.map((s) => (s === old ? next : s));
    this.screens.delete(old);
    this.drawBar(next);
    this.layout();
    old.el.remove();
    this.appear(next);
    this.warm();
    return next;
  }

  private async hibernate(): Promise<void> {
    if (this.opening) return;
    this.opening = true;
    const screen = this.top;
    try {
      await this.swap(screen, screen.url, await screen.call<ScreenState>('captureState'));
      this.toast('WebViewを作り直しました');
    } finally {
      this.opening = false;
    }
  }

  private async refresh(): Promise<void> {
    const screen = this.top;
    if ('refreshing' in screen.el.dataset) return;
    screen.el.dataset.refreshing = '';
    await screen.call('refresh').catch(() => {});
    delete screen.el.dataset.refreshing;
  }

  private async switchTab(id: string): Promise<void> {
    const tab = this.tabItems.find((t) => t.id === id);
    if (!tab || this.opening) return;
    this.leave(this.top);
    let stack = this.roots.get(tab.url);
    const isNew = !stack;
    if (!stack) this.roots.set(tab.url, stack = { kind: 'root', screens: [this.take()] });
    this.stacks = [stack];
    this.layout();
    if (isNew) await this.render(this.top, tab.url);
    this.appear(this.top);
    this.warm();
  }

  scrolled(screen: Screen, isScrolled: boolean): void {
    screen.scrolled = isScrolled;
    screen.el.toggleAttribute('data-scrolled', isScrolled);
  }

  // ---- Chrome ----

  private layout(): void {
    const isShown = new Set(this.stacks.flatMap((s) => s.screens));
    for (const stack of this.roots.values()) {
      for (const screen of stack.screens) screen.el.hidden = !isShown.has(screen);
    }
    this.stacks.forEach(({ screens }, depth) => screens.forEach((screen, i) => {
      screen.el.style.zIndex = String(depth * 100 + i * 2 + 1);
      screen.el.dataset.state = i < screens.length - 1 ? 'under' : 'top';
      screen.el.inert = screen !== this.top;
    }));
    const over = this.stacks.length - 1;
    this.scrim.style.zIndex = String(over * 100);
    this.scrim.toggleAttribute('data-shown', over > 0);
    this.drawTabs();
    this.refreshButton.hidden = !this.top.options.pullToRefresh;
  }

  private drawTabs(): void {
    this.tabs.hidden = this.tabItems.length < 2 || this.top.options.tabBarHidden === true;
    this.view.toggleAttribute('data-tabs', !this.tabs.hidden);
    const current = [...this.roots].find(([, stack]) => stack === this.stacks[0])?.[0];
    this.tabs.replaceChildren(...this.tabItems.map((tab) => {
      const button = el('button', '', { type: 'button', onclick: () => void this.switchTab(tab.id) });
      if (tab.url === current) button.setAttribute('aria-current', 'page');
      button.append(icon(tab.systemIcon) ?? '', el('span', '', { textContent: tab.title }));
      return button;
    }));
  }

  private drawBar(screen: Screen): void {
    const { options, bar } = screen;
    const stack = this.stacks.find((s) => s.screens.includes(screen));
    const index = stack?.screens.indexOf(screen) ?? 0;
    const left = el('div', 'left');
    const right = el('div', 'right');
    const back = (name: string, label: string, text = '') => {
      const button = el('button', '', { type: 'button', ariaLabel: label, onclick: () => void this.back(screen) });
      button.append(icon(name)!, text);
      left.append(button);
    };
    if (index > 0) back('chevron.left', '戻る', this.platform === 'ios' ? stack!.screens[index - 1].options.backTitle : '');
    else if (this.platform === 'android' && stack && stack.kind !== 'root' && !options.leftButtons?.length) back('xmark', '閉じる');
    left.append(...(options.leftButtons ?? []).map((b) => this.barButton(screen, b)));
    right.append(...(options.rightButtons ?? []).map((b) => this.barButton(screen, b)));
    bar.replaceChildren(left, el('strong', '', { textContent: options.title ?? '' }), right);
    if (options.largeTitle) bar.append(el('b', 'large', { textContent: options.title ?? '', ariaHidden: 'true' }));
    bar.hidden = options.headerShown === false;
    screen.el.toggleAttribute('data-grabber', options.sheetGrabber === true);
  }

  private barButton(screen: Screen, { id, title, systemIcon, accessibilityLabel, style, disabled, menu }: BarButton): HTMLElement {
    const button = el('button', style ?? 'plain', { type: 'button', disabled: disabled ?? false });
    button.append(icon(systemIcon) ?? title ?? systemIcon ?? id);
    if (accessibilityLabel) button.ariaLabel = accessibilityLabel;
    button.onclick = async () => {
      const menuItemId = menu && await this.choose('menu', { items: menu });
      if (!menu || menuItemId) screen.send('screen.buttonPress', { id, menuItemId });
    };
    return button;
  }

  private toast(message: string): void {
    this.view.querySelector('.toast')?.remove();
    const toast = el('p', 'toast', { textContent: message });
    toast.setAttribute('role', 'status');
    this.view.append(toast);
    setTimeout(() => toast.remove(), 2500);
  }

  private alert(params: { title?: string; message?: string; items: MenuItem[] }): Promise<string | undefined> {
    return this.choose('alert', params);
  }

  /** An alert, an action sheet or a menu. Resolves with the id of the pressed button. */
  private choose(kind: 'alert' | 'sheet' | 'menu', { title, message, items, content }: { title?: string; message?: string; items: MenuItem[]; content?: HTMLElement }): Promise<string | undefined> {
    return new Promise((resolve) => {
      const layer = el('div', `layer ${kind}`);
      const box = el('div', 'box');
      box.setAttribute('role', kind === 'alert' ? 'alertdialog' : 'dialog');
      box.ariaLabel = title ?? message ?? 'メニュー';
      const finish = (id?: string) => { layer.remove(); resolve(id); };
      if (title) box.append(el('strong', '', { textContent: title }));
      if (message) box.append(el('p', '', { textContent: message }));
      if (content) box.append(content);
      const buttons = el('div', 'buttons');
      const all = kind === 'sheet' ? [...items, { id: '', title: 'キャンセル' }] : items;
      buttons.append(...all.map((item) => {
        const button = el('button', item.destructive ? 'destructive' : '', { type: 'button', disabled: item.disabled ?? false, onclick: () => finish(item.id || undefined) });
        button.append(item.checked ? icon('checkmark')! : '', item.title);
        return button;
      }));
      box.append(buttons);
      layer.append(box);
      layer.onclick = (event) => { if (event.target === layer && kind !== 'alert') finish(); };
      layer.onkeydown = (event) => { if (event.key === 'Escape' && kind !== 'alert') finish(); };
      this.view.append(layer);
      box.querySelector<HTMLElement>('input, button')?.focus({ preventScroll: true });
    });
  }

  private async pickDate({ mode, title, value, min, max }: { mode: 'date' | 'time' | 'datetime'; title?: string; value?: number; min?: number; max?: number }): Promise<{ value?: number }> {
    const local = (time: number) => new Date(time - new Date(time).getTimezoneOffset() * 60_000).toISOString();
    const text = (time: number) => (mode === 'date' ? local(time).slice(0, 10) : mode === 'time' ? local(time).slice(11, 16) : local(time).slice(0, 16));
    const start = value ?? Date.now();
    const input = el('input', '', { type: mode === 'datetime' ? 'datetime-local' : mode, value: text(start) });
    input.ariaLabel = title ?? '日付';
    if (min !== undefined) input.min = text(min);
    if (max !== undefined) input.max = text(max);
    const answer = await this.choose('alert', { title, content: input, items: [{ id: '', title: 'キャンセル' }, { id: 'ok', title: '完了' }] });
    if (!answer || !input.value) return {};
    const time = mode === 'date' ? `${input.value}T00:00` : mode === 'time' ? `${local(start).slice(0, 10)}T${input.value}` : input.value;
    return { value: new Date(time).getTime() };
  }

  private async permission(name: string): Promise<'granted' | 'denied'> {
    const known = this.permissions.get(name);
    if (known) return known;
    const what = { camera: 'カメラ', location: '位置情報', notifications: '通知' }[name] ?? name;
    const answer = await this.alert({ title: `${what}の使用を許可しますか？`, items: [{ id: 'denied', title: '許可しない' }, { id: 'granted', title: '許可' }] });
    this.permissions.set(name, answer as 'granted' | 'denied');
    return answer as 'granted' | 'denied';
  }

  // ---- Bridge ----

  private broadcast(from: Screen, topic: string, payload: unknown): void {
    for (const screen of this.screens) if (screen !== from && screen !== this.spare) screen.send(topic, payload);
  }

  private changeSession(loggedIn: boolean): void {
    this.loggedIn = loggedIn;
    this.queries.clear();
    for (const screen of this.screens) screen.send('session.changed', { loggedIn });
  }

  async answer(screen: Screen, method: string, params: any): Promise<unknown> {
    switch (method) {
      case 'navigation.push': return this.open(params, screen);
      case 'navigation.present': return this.open(params, screen, true);
      case 'navigation.replace': {
        if (screen !== this.top) throw new Error('not_visible');
        const next = await this.swap(screen, params.url);
        return { screenId: next.id };
      }
      case 'navigation.pop': return this.pop(screen, params.result);
      case 'navigation.dismiss': return this.dismiss(screen, params.result);
      case 'navigation.popToRoot': {
        const closing = this.stack.screens.slice(1);
        if (closing.length > 0) this.close(closing);
        return;
      }
      case 'navigation.setResult': screen.result = params.result; return;
      case 'navigation.setBackGuard': screen.guarded = params.enabled; return;
      case 'navigation.switchTab': return this.switchTab(params.id);
      case 'screen.setOptions':
        Object.assign(screen.options, params);
        this.drawBar(screen);
        if (screen === this.top) this.refreshButton.hidden = !screen.options.pullToRefresh;
        return;
      case 'ui.alert':
        return { id: await this.alert({ ...params, items: params.buttons.map((b: { style?: string }) => ({ ...b, destructive: b.style === 'destructive' })) }) };
      case 'ui.actionSheet': return { id: await this.choose('sheet', params) };
      case 'ui.menu': return { id: await this.choose('menu', params) };
      case 'ui.datePicker': return this.pickDate(params);
      case 'ui.toast': return this.toast(params.message);
      case 'haptics.impact': case 'haptics.selection': case 'haptics.notification': {
        delete this.root.dataset.haptic;
        this.root.getBoundingClientRect();
        this.root.dataset.haptic = '';
        return;
      }
      case 'store.get': return { value: this.store[params.key] ?? null };
      case 'store.set':
        if (params.value === null) delete this.store[params.key]; else this.store[params.key] = params.value;
        return this.broadcast(screen, 'store.changed', params);
      case 'store.getQuery': return { entry: this.queries.get(params.hash) };
      case 'store.setQuery':
        this.queries.set(params.hash, params);
        return this.broadcast(screen, 'store.queryChanged', { hash: params.hash, updatedAt: params.updatedAt });
      case 'store.invalidateQueries': {
        const prefix = params.keyPrefix.slice(0, -1);
        for (const hash of this.queries.keys()) if (hash === params.keyPrefix || hash.startsWith(`${prefix},`)) this.queries.delete(hash);
        return this.broadcast(screen, 'store.queriesInvalidated', params);
      }
      case 'storage.get': return { value: this.storage.get(params.key) };
      case 'storage.set': this.storage.set(params.key, params.value); return;
      case 'storage.remove': this.storage.delete(params.key); return;
      case 'device.share': {
        const answer = await this.choose('sheet', { title: params.title, message: params.url ?? params.text, items: [{ id: 'copy', title: 'コピー' }, { id: 'mail', title: 'メール' }] });
        return { completed: answer !== undefined };
      }
      case 'device.authenticate':
        return { success: await this.alert({ title: params.reason, items: [{ id: 'no', title: 'キャンセル' }, { id: 'yes', title: this.platform === 'ios' ? 'Face ID' : '指紋' }] }) === 'yes' };
      case 'device.getPermission': return { status: this.permissions.get(params.name) ?? 'undetermined' };
      case 'device.requestPermission': return { status: await this.permission(params.name) };
      case 'device.getPosition':
        if (await this.permission('location') !== 'granted') throw new Error('permission_denied');
        return { latitude: 35.6812, longitude: 139.7671, accuracy: 10, timestamp: Date.now() };
      case 'app.openExternal': return this.toast(`アプリ内ブラウザで ${params.url} を開きます`);
      case 'session.getAccessToken': return this.loggedIn ? { token: 'demo-token' } : {};
      case 'session.login': {
        const answer = await this.alert({ title: 'ログインしますか？', message: 'アプリでは、ここにログインの画面が出ます。', items: [{ id: 'no', title: 'キャンセル' }, { id: 'yes', title: 'ログイン' }] });
        if (answer === 'yes') this.changeSession(true);
        return { loggedIn: this.loggedIn };
      }
      case 'session.logout': return this.changeSession(false);
      default: throw new Error('not_supported');
    }
  }
}
