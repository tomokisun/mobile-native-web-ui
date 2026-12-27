import { BridgeError, native, now, on, type AppState, type BarButton, type Json, type NativeEvents, type NotificationPayload, type OpenParams, type Presentation, type ScreenOptions, type ShareParams } from '@mnwui/bridge';
import { useQueries } from '@tanstack/react-query';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type DependencyList } from 'react';
import { useScreenContext, type Route } from './context.ts';
import { appeared, opened } from './results.ts';
import type { QuerySpec } from './query.ts';
import { backGuard, buttonHandlers, refreshHandler } from './screenHandlers.ts';

export interface OpenOptions {
  /** Overrides the route manifest. */
  presentation?: Presentation;
}

export interface Navigation {
  /**
   * Opens a URL the way the route manifest says. Resolves when that screen closes, with the
   * result it returned. If this screen may be hibernated meanwhile, use `useScreenResult`.
   */
  push<T = Json>(url: string, options?: OpenOptions): Promise<T | undefined>;
  /** Like `push`, but always over the current stack. */
  present<T = Json>(url: string, options?: OpenOptions): Promise<T | undefined>;
  replace(url: string): Promise<void>;
  /** Goes back one screen, optionally with a result. */
  pop(result?: Json): Promise<void>;
  popToRoot(): Promise<void>;
  /** Closes the modal or sheet this screen is in, optionally with a result. */
  dismiss(result?: Json): Promise<void>;
  /** Sets the result that is delivered however the screen closes. */
  setResult(result: Json): Promise<void>;
  switchTab(id: string): Promise<void>;
  /** Shows a count or a short text on a tab. `0`, `''` and `null` remove it. */
  setTabBadge(id: string, badge: number | string | null): Promise<void>;
  share(content: string | ShareParams): Promise<boolean>;
}

const tappedAt = () => {
  const event = typeof window === 'undefined' ? undefined : window.event;
  return event?.isTrusted ? performance.timeOrigin + event.timeStamp : now();
};

const openParams = (url: string, options?: OpenOptions): OpenParams => ({ url, tappedAt: tappedAt(), ...options });

const navigation: Navigation = {
  push: (url, options) => opened(native.navigation.push(openParams(url, options))),
  present: (url, options) => opened(native.navigation.present(openParams(url, options))),
  replace: async (url) => {
    try {
      await native.navigation.replace({ url });
    } catch (error) {
      // A redirect while the screen is drawn comes before the shell has put the screen on its stack.
      if (!(error instanceof BridgeError) || error.code !== 'not_visible') throw error;
      await appeared();
      await native.navigation.replace({ url });
    }
  },
  pop: (result) => native.navigation.pop({ result }),
  popToRoot: () => native.navigation.popToRoot(),
  dismiss: (result) => native.navigation.dismiss({ result }),
  setResult: (result) => native.navigation.setResult({ result }),
  switchTab: (id) => native.navigation.switchTab({ id }),
  setTabBadge: (id, badge) => native.navigation.setTabBadge({ id, text: badge ? String(badge) : undefined }),
  share: async (content) =>
    (await native.device.share(typeof content === 'string' ? (/^https?:/.test(content) ? { url: content } : { text: content }) : content)).completed,
};

export const useNavigation = (): Navigation => navigation;

export function useRoute<P extends Record<string, string> = Record<string, string>>(): Route & { params: P } {
  return useScreenContext().route as Route & { params: P };
}

type Field<T> = T extends QuerySpec<infer D> ? D : T;
type Resolved<T> = T extends QuerySpec<infer D> ? D : T extends object ? { [K in keyof T]: Field<T[K]> } : T;
type DataOf<T> = T extends (...args: any[]) => infer R ? Resolved<Awaited<R>> : T;

/**
 * The loader's data. Queries stay subscribed, so updates from any WebView re-render.
 * Pass `typeof loader` to infer the type.
 */
export function useLoaderData<T = any>(): DataOf<T> {
  const { data } = useScreenContext();
  const specs = data.kind === 'query' ? [data.spec] : data.kind === 'record' ? data.specs.map(([, spec]) => spec) : [];
  const results = useQueries({ queries: specs });
  if (data.kind === 'value') return data.value as DataOf<T>;
  if (data.kind === 'query') return results[0].data as DataOf<T>;
  const merged = { ...data.value };
  data.specs.forEach(([key], i) => { merged[key] = results[i].data; });
  return merged as DataOf<T>;
}

export interface BarButtonOptions extends Omit<BarButton, 'menu'> {
  onPress?: () => void;
  menu?: (NonNullable<BarButton['menu']>[number] & { onPress?: () => void })[];
}

export interface DynamicScreenOptions extends Omit<ScreenOptions, 'leftButtons' | 'rightButtons'> {
  leftButtons?: BarButtonOptions[];
  rightButtons?: BarButtonOptions[];
  /** Asked before leaving the screen. Return false to stay. */
  onBack?: () => boolean | Promise<boolean>;
  /** Pull to refresh. Without it, `pullToRefresh: true` refetches the loader's queries. */
  onRefresh?: () => void | Promise<void>;
}

/** Overrides the static options while the screen is mounted. `deps` is optional; handlers are always current. */
export function useScreenOptions(options: DynamicScreenOptions, _deps?: DependencyList): void {
  const { onBack, onRefresh, leftButtons, rightButtons, ...rest } = options;
  const owner = useRef({}).current;

  useLayoutEffect(() => {
    for (const button of [...(leftButtons ?? []), ...(rightButtons ?? [])]) {
      buttonHandlers.set(button.id, (item) => (item ? button.menu?.find((m) => m.id === item)?.onPress : button.onPress)?.());
    }
    backGuard.set(owner, onBack);
    refreshHandler.set(owner, onRefresh);
  });
  useEffect(() => () => { backGuard.set(owner, undefined); refreshHandler.set(owner, undefined); }, [owner]);

  const strip = (buttons?: BarButtonOptions[]) => buttons?.map(({ onPress: _, menu, ...b }) => ({ ...b, menu: menu?.map(({ onPress: __, ...m }) => m) }));
  const wire: ScreenOptions = { ...rest, leftButtons: strip(leftButtons), rightButtons: strip(rightButtons) };
  if (onRefresh) wire.pullToRefresh = true;
  const json = JSON.stringify(wire);
  const guarded = onBack !== undefined;

  const { largeTitle } = options;
  useLayoutEffect(() => {
    if (largeTitle !== undefined) document.documentElement.toggleAttribute('data-large-title', largeTitle);
  }, [largeTitle]);
  // Layout effects run before `ready` is reported, so the bar is right when the push starts.
  useLayoutEffect(() => { if (json !== '{}') void native.screen.setOptions(JSON.parse(json)); }, [json]);
  useLayoutEffect(() => {
    if (!guarded) return;
    void native.navigation.setBackGuard({ enabled: true });
    return () => {
      backGuard.set(owner, undefined);
      if (!backGuard.current) void native.navigation.setBackGuard({ enabled: false });
    };
  }, [guarded, owner]);
}

export interface ScreenLifecycle {
  onAppear?: () => void;
  onDisappear?: () => void;
  /** The transition has finished. */
  onFocus?: () => void;
  onBlur?: () => void;
  onAppState?: (state: AppState) => void;
  onMemoryWarning?: () => void;
  onDeepLink?: (url: string) => void;
  /** A notification arrived while the app is in front. */
  onNotification?: (notification: NotificationPayload) => void;
  /** The user tapped a notification. The shell has already opened its `url`. */
  onNotificationOpen?: (notification: NotificationPayload) => void;
}

export function useScreenLifecycle(callbacks: ScreenLifecycle): void {
  const latest = useLatest(callbacks);
  useEffect(() => {
    const offs = [
      on('screen.appear', () => latest.current.onAppear?.()),
      on('screen.disappear', () => latest.current.onDisappear?.()),
      on('screen.focus', () => latest.current.onFocus?.()),
      on('screen.blur', () => latest.current.onBlur?.()),
      on('app.state', ({ state }) => latest.current.onAppState?.(state)),
      on('app.memoryWarning', () => latest.current.onMemoryWarning?.()),
      on('app.deepLink', ({ url }) => latest.current.onDeepLink?.(url)),
      on('notifications.received', (notification) => latest.current.onNotification?.(notification)),
      on('notifications.opened', (notification) => latest.current.onNotificationOpen?.(notification)),
    ];
    return () => offs.forEach((off) => off());
  }, [latest]);
}

/** Receives results even when this screen was hibernated after it opened the other one. */
export function useScreenResult<T = Json>(listener: (result: T | undefined, url: string) => void): void {
  const latest = useLatest(listener);
  useEffect(() => on('navigation.result', ({ result, url }) => latest.current(result as T | undefined, url)), [latest]);
}

/** Listens to an event an app's own native module sends, while the component is mounted. */
export function useNativeEvent<T extends keyof NativeEvents>(topic: T, listener: (payload: NativeEvents[T]) => void): void {
  const latest = useLatest(listener);
  useEffect(() => on(topic, (payload) => latest.current(payload)), [topic, latest]);
}

/** State that survives hibernation and process kills. Values must be JSON. */
export function useScreenState<T>(key: string, initial: T): [T, (next: T | ((previous: T) => T)) => void] {
  const { state, stateChanged } = useScreenContext();
  const [value, setValue] = useState<T>(() => (key in state.values ? state.values[key] as T : initial));
  const current = useRef(value);
  const set = useCallback((next: T | ((previous: T) => T)) => {
    current.current = typeof next === 'function' ? (next as (previous: T) => T)(current.current) : next;
    state.values[key] = current.current as Json;
    stateChanged();
    setValue(current.current);
  }, [key, state, stateChanged]);
  return [value, set];
}

export function useLatest<T>(value: T): { readonly current: T } {
  const ref = useRef(value);
  useLayoutEffect(() => { ref.current = value; });
  return useMemo(() => ref, []);
}
