import { receive } from './bridge.ts';
import type { AccessToken, BarButton, Json, Manifest, ManifestRoute, ManifestTab, NativeEvents, PendingWrite, QueryEntry, ScreenOptions, StoreSetParams } from './contract.ts';
import { BridgeError, type NativeTopic } from './envelope.ts';
import { contractCapabilities } from './generated/capabilities.ts';
import { pickLanguage, translateOptions } from './locales.ts';
import { installHandlers, type ShellHandlers } from './testing.ts';

export interface BrowserShellOptions {
  /** The route of a path, normally from the route table. */
  routeFor?: (path: string) => Pick<ManifestRoute, 'presentation' | 'options'> | undefined;
  /** Asked for only while logged in. */
  accessToken?: () => AccessToken | Promise<AccessToken>;
  /** For the app's own modules. */
  handlers?: ShellHandlers;
  tabs?: ManifestTab[];
  /** The languages of the manifest. */
  locales?: Manifest['locales'];
}

const send = <T extends NativeTopic>(topic: T, payload: NativeEvents[T]) => void receive({ v: 1, kind: 'event', topic, payload });
const STORE = 'mnwui.store';
const RESULT = 'mnwui.result';
const LOCALE = 'mnwui.locale';
const QUERIES = 'mnwui.queries';
const OUTBOX = 'mnwui.outbox';
const LOGGED_IN = 'mnwui.loggedIn';
const TAB = 'mnwui.tab';
const BADGES = 'mnwui.badges';
const TAB_BAR_HEIGHT = 50;

/**
 * Stands in for the native shell in a plain browser, so screens can be developed and
 * tested without a device. Every navigation is a page load: one screen, one JS context,
 * as in the app.
 */
export function installBrowserShell({ routeFor, accessToken, tabs = [], locales = [], handlers = {} }: BrowserShellOptions = {}): { store: Record<string, Json> } {
  const store = readJson<Record<string, Json>>(localStorage, STORE) ?? {};
  const language = pickLanguage(locales.map(({ tag }) => tag), [...navigator.languages], localStorage.getItem(LOCALE) ?? undefined);
  const strings = locales.find(({ tag }) => tag === language?.locale)?.strings ?? {};
  const translate = (title: string) => (strings[title] as string | undefined) ?? title;
  const route = routeFor?.(location.pathname);
  let current = translateOptions(route?.options ?? {}, translate);
  let guarded = false;
  // Tabs keep no stacks here, only which one was opened last.
  const rootTab = tabs.find(({ url }) => new URL(url, location.origin).pathname === location.pathname);
  if (rootTab) sessionStorage.setItem(TAB, rootTab.id);
  const tab = tabs.find(({ id }) => id === sessionStorage.getItem(TAB)) ?? tabs[0];
  const isModal = route?.presentation === 'modal' || route?.presentation === 'sheet';
  const bar = createBar();
  const tabBar = tabs.length > 0 && !isModal ? createTabBar() : undefined;
  const badges = () => readJson<Record<string, string>>(sessionStorage, BADGES) ?? {};
  const draw = () => {
    drawBar(bar, current, rootTab ? undefined : back);
    if (tabBar) drawTabBar(tabBar, tabs.map((each) => ({ ...each, title: translate(each.title), badge: badges()[each.id], selected: each === tab })), current.tabBarHidden);
  };
  const findTab = (id: string) => {
    const found = tabs.find((each) => each.id === id);
    if (!found) throw new BridgeError('bad_params', `no tab ${id}`);
    return found;
  };
  draw();

  async function back(): Promise<void> {
    if (guarded) {
      const reply = await receive({ v: 1, kind: 'call', id: 'browser', module: 'screen', method: 'confirmBack', params: {} });
      if (reply?.ok && !(reply.value as { allow: boolean }).allow) return;
    }
    if (history.length > 1) history.back();
    else location.assign(tab?.url ?? '/');
  }
  const open = (url: string) => { location.assign(url); return {}; };
  const close = (result?: Json) => {
    if (result !== undefined) setResult(result);
    if (history.length > 1) history.back();
  };
  const setResult = (result?: Json) =>
    sessionStorage.setItem(RESULT, JSON.stringify({ screenId: 'browser', url: location.pathname + location.search, result }));

  // The opener is a fresh page after history.back(), so its result waits in sessionStorage.
  const result = readJson<NativeEvents['navigation.result']>(sessionStorage, RESULT);
  if (result && result.url !== location.pathname + location.search) {
    sessionStorage.removeItem(RESULT);
    setTimeout(() => send('navigation.result', result));
  }

  addEventListener('storage', (event) => {
    if (event.key !== STORE) return;
    const next = readJson<Record<string, Json>>(localStorage, STORE) ?? {};
    for (const key of new Set([...Object.keys(store), ...Object.keys(next)])) {
      if (JSON.stringify(store[key]) === JSON.stringify(next[key])) continue;
      store[key] = next[key] ?? null;
      send('store.changed', { key, value: store[key] } satisfies StoreSetParams);
    }
  });
  document.addEventListener('visibilitychange', () => send('app.state', { state: document.hidden ? 'background' : 'active' }));

  const appear = () => { send('screen.appear', {}); send('screen.focus', {}); };
  addEventListener('pagehide', () => { send('screen.blur', {}); send('screen.disappear', {}); });
  addEventListener('pageshow', (event) => { if (event.persisted) appear(); });
  for (const type of ['online', 'offline']) addEventListener(type, () => send('app.network', { online: navigator.onLine }));

  const saved = () => readJson<Record<string, QueryEntry>>(localStorage, QUERIES) ?? {};
  const waiting = () => readJson<PendingWrite[]>(localStorage, OUTBOX) ?? [];
  const setWaiting = (writes: PendingWrite[]) => {
    localStorage.setItem(OUTBOX, JSON.stringify(writes));
    setTimeout(() => send('outbox.changed', {}));
  };
  const setError = (id: string, error?: string) => setWaiting(waiting().map((write) => (write.id === id ? { ...write, error } : write)));
  const removeWrite = (id: string) => setWaiting(waiting().filter((write) => write.id !== id));
  /** The next user must not see anything of the last one. */
  const sessionChanged = (loggedIn: boolean) => {
    if (loggedIn) localStorage.setItem(LOGGED_IN, 'true'); else localStorage.removeItem(LOGGED_IN);
    localStorage.removeItem(QUERIES);
    setWaiting([]);
    send('session.changed', { loggedIn });
  };

  installHandlers({
    navigation: {
      push: ({ url }) => open(url),
      present: ({ url }) => open(url),
      replace: ({ url }) => { location.replace(url); return {}; },
      pop: ({ result }) => close(result),
      prepare: () => {},
      dismiss: ({ result }) => close(result),
      popToRoot: () => void open(tab?.url ?? '/'),
      switchTab: ({ id }) => void open(findTab(id).url),
      setTabBadge: ({ id, text }) => {
        sessionStorage.setItem(BADGES, JSON.stringify({ ...badges(), [findTab(id).id]: text }));
        draw();
      },
      setResult: ({ result }) => setResult(result),
      setBackGuard: ({ enabled }) => { guarded = enabled; },
    },
    screen: { setOptions: (options) => { current = { ...current, ...options }; draw(); } },
    ui: {
      alert: ({ title, message, buttons }) => {
        const text = [title, message].filter(Boolean).join('\n\n');
        const cancel = buttons.find((b) => b.style === 'cancel');
        if (buttons.length < 2) { alert(text); return { id: buttons[0]?.id }; }
        return { id: confirm(text) ? buttons.find((b) => b !== cancel)?.id : cancel?.id };
      },
      actionSheet: choose,
      menu: choose,
      datePicker: ({ title, value }) => {
        const text = prompt(title ?? '', new Date(value ?? Date.now()).toISOString());
        const time = text ? Date.parse(text) : NaN;
        return Number.isNaN(time) ? {} : { value: time };
      },
      toast: ({ message }) => console.info(`[toast] ${message}`),
    },
    session: {
      getAccessToken: () => (localStorage.getItem(LOGGED_IN) ? accessToken?.() : undefined) ?? {},
      login: () => { sessionChanged(true); return { loggedIn: true }; },
      logout: () => sessionChanged(false),
    },
    store: {
      get: ({ key }) => ({ value: store[key] ?? null }),
      set: ({ key, value }) => {
        if (value === null) delete store[key]; else store[key] = value;
        localStorage.setItem(STORE, JSON.stringify(store));
      },
      getQuery: ({ hash, offline }) => ({ entry: offline ? saved()[hash] : undefined }),
      setQuery: (entry) => { if (entry.offline) localStorage.setItem(QUERIES, JSON.stringify({ ...saved(), [entry.hash]: entry })); },
      invalidateQueries: ({ keyPrefix }) => {
        const open = keyPrefix.slice(0, -1);
        const entries = Object.entries(saved()).map(([hash, entry]) =>
          [hash, open === '[' || hash === keyPrefix || hash.startsWith(`${open},`) ? { ...entry, updatedAt: 0 } : entry]);
        localStorage.setItem(QUERIES, JSON.stringify(Object.fromEntries(entries)));
      },
    },
    outbox: {
      add: (write) => setWaiting([...waiting(), write]),
      list: () => ({ writes: waiting() }),
      take: () => ({ write: waiting().find((write) => write.error === undefined) }),
      finish: ({ id, outcome, error }) => {
        if (outcome === 'sent') removeWrite(id);
        else if (outcome === 'refused') setError(id, error ?? '');
      },
      retry: ({ id }) => setError(id),
      remove: ({ id }) => removeWrite(id),
    },
    storage: {
      get: ({ key }) => ({ value: localStorage.getItem(`mnwui.storage.${key}`) ?? undefined }),
      set: ({ key, value }) => localStorage.setItem(`mnwui.storage.${key}`, value),
      remove: ({ key }) => localStorage.removeItem(`mnwui.storage.${key}`),
    },
    device: {
      share: async (params) => {
        if (navigator.share) return navigator.share(params).then(() => ({ completed: true }), () => ({ completed: false }));
        await navigator.clipboard?.writeText(params.url ?? params.text ?? '');
        return { completed: true };
      },
      pickImage: async ({ multiple }) => ({ images: await pickFiles(multiple ?? false) }),
      getPosition: () => new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(
        ({ coords, timestamp }) => resolve({ latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy, timestamp }),
        (error) => reject(new BridgeError(error.code === error.PERMISSION_DENIED ? 'permission_denied' : 'location_failed', error.message)),
      )),
      authenticate: ({ reason }) => ({ success: confirm(reason) }),
      getPermission: () => ({ status: 'granted' }),
      requestPermission: () => ({ status: 'granted' }),
    },
    notifications: { register: () => { throw new BridgeError('unavailable', 'a browser has no push notifications'); } },
    app: {
      openExternal: ({ url }) => void window.open(url, '_blank', 'noopener'),
      setLocale: ({ locale }) => {
        if (locale === undefined) localStorage.removeItem(LOCALE);
        else if (locales.some(({ tag }) => tag === locale)) localStorage.setItem(LOCALE, locale);
        else throw new BridgeError('bad_params', `${locale} is not in the manifest`);
        // The server may have answered in the last language.
        localStorage.removeItem(QUERIES);
        location.reload();
      },
    },
    ...handlers,
  }, { language, capabilities: { ...contractCapabilities, ...capabilitiesOf(handlers) } }, (topic) => { if (topic === 'screen.ready') setTimeout(appear); });
  return { store };
}

const capabilitiesOf = (handlers: ShellHandlers) => Object.fromEntries(
  Object.entries(handlers).flatMap(([module, methods]) => Object.keys(methods).map((method) => [`${module}.${method}`, 1])),
);

function choose({ title, items }: { title?: string; items: { id: string; title: string; disabled?: boolean }[] }) {
  const enabled = items.filter((i) => !i.disabled);
  const answer = prompt([title, ...enabled.map((item, i) => `${i + 1}. ${item.title}`)].filter(Boolean).join('\n'));
  return { id: enabled[Number(answer) - 1]?.id };
}

function pickFiles(multiple: boolean): Promise<{ url: string; width: number; height: number }[]> {
  return new Promise((resolve) => {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*', multiple });
    input.oncancel = () => resolve([]);
    input.onchange = async () => resolve(await Promise.all([...(input.files ?? [])].map(async (file) => {
      const { width, height } = await createImageBitmap(file);
      return { url: URL.createObjectURL(file), width, height };
    })));
    input.click();
  });
}

function readJson<T>(storage: Storage, key: string): T | undefined {
  try { return JSON.parse(storage.getItem(key) ?? 'null') ?? undefined; } catch { return undefined; }
}

function createBar(): HTMLElement {
  const bar = document.createElement('header');
  bar.dataset.mnwuiBrowserBar = '';
  bar.style.cssText = 'position:sticky;top:0;z-index:1000;display:flex;align-items:center;gap:8px;min-height:44px;padding:0 12px;'
    + 'background:Canvas;color:CanvasText;border-bottom:1px solid color-mix(in srgb,CanvasText 15%,transparent)';
  document.body.prepend(bar);
  return bar;
}

function drawBar(bar: HTMLElement, options: ScreenOptions, back?: () => void): void {
  bar.hidden = options.headerShown === false;
  bar.style.display = bar.hidden ? 'none' : 'flex';
  document.title = options.title ?? '';
  const button = (label: string, onClick: () => void, disabled = false) => {
    const el = Object.assign(document.createElement('button'), { type: 'button', textContent: label, onclick: onClick, disabled });
    el.style.cssText = 'font:inherit;border:0;background:none;color:LinkText';
    return el;
  };
  const press = (b: BarButton) => () => {
    const menuItemId = b.menu && choose({ title: b.title, items: b.menu }).id;
    if (!b.menu || menuItemId) send('screen.buttonPress', { id: b.id, menuItemId });
  };
  const buttons = (list: BarButton[] = []) =>
    list.map((b) => button(b.title ?? b.accessibilityLabel ?? b.systemIcon ?? b.id, press(b), b.disabled));
  const title = Object.assign(document.createElement('strong'), { textContent: options.title ?? '' });
  title.style.cssText = 'flex:1;text-align:center';
  bar.replaceChildren(...(back ? [button('‹', back)] : []), ...buttons(options.leftButtons), title, ...buttons(options.rightButtons));
}

function createTabBar(): HTMLElement {
  const bar = document.createElement('nav');
  bar.dataset.mnwuiBrowserTabs = '';
  bar.style.cssText = `position:fixed;inset:auto 0 0;z-index:1000;height:${TAB_BAR_HEIGHT}px;`
    + 'background:Canvas;color:CanvasText;border-top:1px solid color-mix(in srgb,CanvasText 15%,transparent)';
  document.body.append(bar);
  return bar;
}

function drawTabBar(bar: HTMLElement, tabs: { title: string; url: string; badge?: string; selected: boolean }[], hidden = false): void {
  bar.style.display = hidden ? 'none' : 'flex';
  // In the app the page ends above the tab bar.
  document.body.style.paddingBottom = hidden ? '' : `${TAB_BAR_HEIGHT}px`;
  document.documentElement.style.setProperty('--mnwui-bottom-inset', hidden ? '0px' : `${TAB_BAR_HEIGHT}px`);
  bar.replaceChildren(...tabs.map(({ title, url, badge, selected }) => {
    const link = Object.assign(document.createElement('a'), { href: url, textContent: badge === undefined ? title : `${title} ${badge || '•'}` });
    link.style.cssText = `flex:1;display:grid;place-items:center;text-decoration:none;color:${selected ? 'LinkText' : 'inherit'}`;
    if (selected) link.setAttribute('aria-current', 'page');
    return link;
  }));
}
