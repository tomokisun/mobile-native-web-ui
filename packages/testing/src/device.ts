import {
  BridgeError, contractCapabilities,
  type AlertButton, type BarButton, type Json, type NativeEvents, type NativeTopic, type PendingWrite, type QueryEntry, type ScreenOptions, type ShellInfo,
} from '@mnwui/bridge';
import type { Situation } from './situation.ts';

export interface NativeCall {
  /** `module.method`, for example `ui.alert`. */
  method: string;
  params: any;
}

/** A screen as the shell sees it. */
export interface Receiver {
  send<T extends NativeTopic>(topic: T, payload: NativeEvents[T]): void;
}

type Navigate = (method: string, params: any) => unknown;

/** The phone and the app around the screens: everything that is not a screen or a stack of them. */
export class Device {
  readonly calls: NativeCall[] = [];
  readonly store: Record<string, Json>;
  private readonly storage: Map<string, string>;
  private readonly queries = new Map<string, QueryEntry>();
  private writes: PendingWrite[] = [];
  /** The write under way and the screen that sends it. */
  private sending?: { id: string; by: Receiver };
  private token?: string;
  private situation: Situation;
  private readonly screens: () => Iterable<Receiver>;
  /** Called for every call of a screen, before it is answered. */
  onCall?: (call: NativeCall) => void;

  constructor(situation: Situation, screens: () => Iterable<Receiver>) {
    this.situation = situation;
    this.screens = screens;
    this.store = { ...situation.store };
    this.storage = new Map(Object.entries(situation.storage ?? {}));
    this.token = situation.session?.token;
  }

  get api() { return this.situation.api; }
  get online(): boolean { return this.situation.online ?? true; }

  get info(): ShellInfo {
    const { platform = 'ios', capabilities, native = {} } = this.situation;
    /** The modules the app adds. */
    const own = Object.entries(native).flatMap(([module, replies]) => Object.keys(replies).map((method) => [`${module}.${method}`, 1]));
    return {
      platform, sdkVersion: '0.1.0', appVersion: '1.0.0', osVersion: platform === 'ios' ? '26.0' : '16',
      capabilities: { ...Object.fromEntries(own), ...contractCapabilities, ...capabilities },
    };
  }

  /** Changes the situation while the app runs. Screens hear about the store and the session. */
  change({ native = {}, api, store = {}, storage = {}, session, ...rest }: Situation): void {
    const wasOnline = this.online;
    const merged = { ...this.situation.native } as Record<string, object>;
    for (const [module, replies] of Object.entries(native)) merged[module] = { ...merged[module], ...replies };
    this.situation = {
      ...this.situation, ...rest, native: merged,
      api: api ? { ...this.situation.api, ...api } : this.situation.api,
      session: session ?? this.situation.session,
    };
    for (const [key, value] of Object.entries(storage)) this.storage.set(key, value);
    for (const [key, value] of Object.entries(store)) this.setStore(key, value);
    if (session) this.setToken(session.token);
    if (this.online !== wasOnline) this.broadcast('app.network', { online: this.online });
  }

  async answer(from: Receiver, method: string, params: any, navigate: Navigate): Promise<unknown> {
    const call = { method, params };
    this.calls.push(call);
    this.onCall?.(call);
    const [module, name] = method.split('.');
    const replies = this.situation.native?.[module as keyof Situation['native']] as Record<string, unknown> | undefined;
    if (replies && name in replies) {
      const reply = replies[name];
      return typeof reply === 'function' ? reply(params) : reply;
    }
    if (module === 'navigation') return navigate(name, params);
    return this.byDefault(from, method, params);
  }

  /** What the shell does when a user picks the harmless answer to everything. */
  private byDefault(from: Receiver, method: string, params: any): unknown {
    const { session = {} } = this.situation;
    switch (method) {
      case 'ui.alert': return { id: harmless(params.buttons)?.id };
      case 'session.getAccessToken':
        if (params.forceRefresh && session.refreshed !== undefined && this.token) this.token = session.refreshed ?? undefined;
        return { token: this.token };
      case 'session.login':
        if (session.login !== false) this.setToken(session.login ?? 'test-token');
        else this.sessionChanged(false);
        return { loggedIn: session.login !== false };
      case 'session.logout': return this.setToken(undefined);
      case 'store.get': return { value: this.store[params.key] ?? null };
      case 'store.set': return this.setStore(params.key, params.value, from);
      case 'store.getQuery': return { entry: this.query(params.hash, params.offline) };
      case 'store.setQuery': return this.setQuery(params, from);
      case 'store.invalidateQueries': return this.invalidateQueries(params.keyPrefix, from);
      case 'outbox.add': return this.setWrites([...this.writes, params]);
      case 'outbox.list': return { writes: this.writes };
      case 'outbox.take': return this.takeWrite(from);
      case 'outbox.finish':
        this.sending = undefined;
        if (params.outcome === 'sent') return this.removeWrite(params.id);
        return this.setWriteError(params.id, params.outcome === 'refused' ? params.error ?? '' : undefined);
      case 'outbox.retry': return this.setWriteError(params.id, undefined);
      case 'outbox.remove': return this.removeWrite(params.id);
      case 'storage.get': return { value: this.storage.get(params.key) };
      case 'storage.set': return void this.storage.set(params.key, params.value);
      case 'storage.remove': return void this.storage.delete(params.key);
      case 'device.share': return { completed: true };
      case 'device.pickImage': return { images: [] };
      case 'device.getPosition': return { latitude: 35.681236, longitude: 139.767125, accuracy: 5, timestamp: Date.now() };
      case 'device.authenticate': return { success: true };
      case 'device.getPermission':
      case 'device.requestPermission': return { status: 'granted' };
      case 'notifications.register': return { service: this.info.platform === 'ios' ? 'apns' : 'fcm', token: 'test-device' };
      default:
        if (!(method in contractCapabilities)) throw new BridgeError('not_found', method);
        return {};
    }
  }

  broadcast<T extends NativeTopic>(topic: T, payload: NativeEvents[T], except?: Receiver): void {
    for (const screen of this.screens()) if (screen !== except) screen.send(topic, payload);
  }

  private setToken(token: string | undefined): void {
    this.token = token;
    this.sessionChanged(token !== undefined);
  }

  /** The next user must not see anything of the last one. */
  private sessionChanged(loggedIn: boolean): void {
    this.queries.clear();
    this.sending = undefined;
    this.setWrites([]);
    this.broadcast('session.changed', { loggedIn });
  }

  private setWrites(writes: PendingWrite[]): void {
    this.writes = writes;
    this.broadcast('outbox.changed', {});
  }
  private removeWrite(id: string): void { this.setWrites(this.writes.filter((write) => write.id !== id)); }
  private setWriteError(id: string, error: string | undefined): void {
    this.setWrites(this.writes.map((write) => (write.id === id ? { ...write, error } : write)));
  }

  private takeWrite(by: Receiver): { write?: PendingWrite; busy?: boolean } {
    // A screen that is gone sends nothing more.
    if (this.sending && this.sending.by !== by && [...this.screens()].includes(this.sending.by)) return { busy: true };
    const write = this.writes.find(({ error }) => error === undefined);
    this.sending = write && { id: write.id, by };
    return { write };
  }

  /** Data saved for use without a connection outlives an invalidation, for when nothing newer comes. */
  private query(hash: string, offline?: boolean): QueryEntry | undefined {
    const entry = this.queries.get(hash);
    return entry?.updatedAt === 0 && !offline ? undefined : entry;
  }

  private setStore(key: string, value: Json, from?: Receiver): void {
    if (value === null) delete this.store[key];
    else this.store[key] = value;
    this.broadcast('store.changed', { key, value }, from);
  }

  private setQuery(entry: QueryEntry, from: Receiver): void {
    const known = this.queries.get(entry.hash);
    if (known && known.updatedAt > entry.updatedAt) return;
    this.queries.set(entry.hash, entry);
    this.broadcast('store.queryChanged', { hash: entry.hash, updatedAt: entry.updatedAt }, from);
  }

  private invalidateQueries(keyPrefix: string, from: Receiver): void {
    const open = keyPrefix.slice(0, -1);
    for (const [hash, entry] of this.queries) {
      if (open !== '[' && hash !== keyPrefix && !hash.startsWith(`${open},`)) continue;
      if (entry.offline) this.queries.set(hash, { ...entry, updatedAt: 0 });
      else this.queries.delete(hash);
    }
    this.broadcast('store.queriesInvalidated', { keyPrefix }, from);
  }
}

const harmless = (buttons: AlertButton[]) =>
  buttons.find((button) => button.style === 'cancel') ?? (buttons.length === 1 ? buttons[0] : undefined);

const labelOf = (item: { id: string; title?: string; accessibilityLabel?: string }) => [item.title, item.accessibilityLabel, item.id];

/** Finds a bar button by what the user sees, or by its id. */
export function findButton(options: ScreenOptions, label: string, item?: string): NativeEvents['screen.buttonPress'] {
  const buttons = [...(options.leftButtons ?? []), ...(options.rightButtons ?? [])];
  const button = pick(buttons, label);
  if (!button.menu) return { id: button.id };
  if (item === undefined) throw new Error(`"${label}" opens a menu. Say which item: press('${label}', '${button.menu[0]?.title ?? ''}')`);
  return { id: button.id, menuItemId: pick(button.menu, item).id };
}

function pick<T extends Pick<BarButton, 'id' | 'title' | 'accessibilityLabel' | 'disabled'>>(items: T[], label: string): T {
  const found = items.find((item) => labelOf(item).includes(label));
  if (!found) throw new Error(`No "${label}" in the bar. It has: ${items.map((item) => labelOf(item).find(Boolean)).join(', ') || 'nothing'}`);
  if (found.disabled) throw new Error(`"${label}" is disabled`);
  return found;
}
