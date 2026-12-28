import { appState } from '@mnwui/react';
import type { Json } from '@mnwui/bridge/contract';

/** A Zustand store, or anything else of this shape. */
export interface SettableStore<S> {
  getState(): S;
  setState(partial: Partial<S>): void;
  subscribe(listener: () => void): () => void;
}

/** A Redux store. */
export interface DispatchStore<S> {
  getState(): S;
  dispatch(action: { type: string; payload: Partial<S> }): unknown;
  subscribe(listener: () => void): () => void;
}

const HYDRATE = 'mnwui/hydrate';

/**
 * Keeps the named parts of a store the same on every screen. Each screen has its own copy of the
 * store; the shell holds the truth and tells the others about changes. The values must be JSON.
 *
 * Call it once, next to where the store is made. A Redux store also needs `sharedReducer(rootReducer)`.
 */
export function shareStore<S extends object>(name: string, store: SettableStore<S> | DispatchStore<S>, keys: (keyof S & string)[]): () => void {
  const receiving = new Set<string>();
  const offs = keys.map((key) => {
    const id = `${name}.${key}`;
    let last = JSON.stringify(store.getState()[key]);
    const receive = () => {
      // In an array, because the shared store takes a bare null as "remove the key".
      const [value] = appState.get<[S[typeof key]]>(id) ?? [];
      const text = JSON.stringify(value);
      if (value === undefined || text === last) return;
      last = text;
      const partial = { [key]: value } as Partial<S>;
      receiving.add(key);
      try {
        if ('setState' in store) store.setState(partial); else store.dispatch({ type: HYDRATE, payload: partial });
      } finally { receiving.delete(key); }
    };
    const send = () => {
      if (receiving.has(key)) return;
      const value = store.getState()[key];
      const text = JSON.stringify(value);
      if (text === last || text === undefined) return;
      last = text;
      void appState.set(id, [value as Json]);
    };
    receive();
    const stops = [appState.subscribe(id, receive), store.subscribe(send)];
    return () => stops.forEach((stop) => stop());
  });
  return () => offs.forEach((off) => off());
}

/** Lets a Redux reducer take the changes other screens made. */
export function sharedReducer<S, A extends { type: string }>(reducer: (state: S | undefined, action: A) => S): (state: S | undefined, action: A) => S {
  return (state, action) => reducer(action.type === HYDRATE && state ? { ...state, ...(action as unknown as { payload: Partial<S> }).payload } : state, action);
}

/** For Jotai: `atomWithStorage(key, initial, sharedStorage())`. The atom has the same value on every screen. */
export function sharedStorage<T>() {
  return {
    getItem: (key: string, initial: T): T => appState.get<T>(key) ?? initial,
    setItem: (key: string, value: T): void => void appState.set(key, value as Json),
    removeItem: (key: string): void => void appState.set(key, null),
    subscribe: (key: string, callback: (value: T) => void, initial: T) =>
      appState.subscribe(key, () => callback(appState.get<T>(key) ?? initial)),
  };
}
