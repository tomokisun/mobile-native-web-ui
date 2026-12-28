import { native, on, type Json } from '@mnwui/bridge';
import { useCallback, useSyncExternalStore } from 'react';
import { useLatest } from './hooks.ts';

const values = new Map<string, Json>();
const listeners = new Map<string, Set<() => void>>();

function apply(key: string, value: Json): void {
  if (value === null) values.delete(key);
  else values.set(key, value);
  listeners.get(key)?.forEach((listener) => listener());
}

export function hydrateStore(store: Record<string, Json>): void {
  for (const [key, value] of Object.entries(store)) apply(key, value);
}

export function startStoreSync(): void {
  on('store.changed', ({ key, value }) => apply(key, value));
}

/** App-wide state. The shell holds the truth and tells every live screen about changes. */
export const appState = {
  get: <T = Json>(key: string): T | undefined => values.get(key) as T | undefined,
  /** `null` removes the key. */
  set(key: string, value: Json): Promise<void> {
    apply(key, value);
    return native.store.set({ key, value });
  },
  subscribe(key: string, listener: () => void): () => void {
    let set = listeners.get(key);
    if (!set) listeners.set(key, (set = new Set()));
    set.add(listener);
    return () => void set.delete(listener);
  },
};

/** Like `useScreenState`, shared by every screen. `null` goes back to `initial`. */
export function useAppState<T>(key: string, initial: T): [T, (next: T | null | ((previous: T) => T | null)) => Promise<void>] {
  const latest = useLatest(initial);
  const value = useSyncExternalStore(
    useCallback((listener) => appState.subscribe(key, listener), [key]),
    () => appState.get<T>(key),
  );
  const set = useCallback((next: T | null | ((previous: T) => T | null)) => {
    const previous = () => appState.get<T>(key) ?? latest.current;
    return appState.set(key, (typeof next === 'function' ? (next as (previous: T) => T | null)(previous()) : next) as Json);
  }, [key, latest]);
  return [value ?? initial, set];
}
