import type { Json, ScreenOptions, ScreenState } from '@mnwui/bridge';
import { createContext, useContext } from 'react';
import type { QuerySpec } from './query.ts';

export interface Route {
  screenId: string;
  url: string;
  pattern: string;
  params: Record<string, string>;
  query: URLSearchParams;
}

/** Loader output split into plain values and the queries behind the rest. */
export type LoaderData =
  | { kind: 'value'; value: unknown }
  | { kind: 'query'; spec: QuerySpec }
  | { kind: 'record'; value: Record<string, unknown>; specs: [string, QuerySpec][] };

/** Mutable state of the one screen this WebView shows. */
export interface ScreenContextValue {
  route: Route;
  data: LoaderData;
  state: ScreenState;
  options: ScreenOptions;
  /** Tells the shell about new state once things settle. */
  stateChanged(): void;
}

export const ScreenContext = createContext<ScreenContextValue | null>(null);

export function useScreenContext(): ScreenContextValue {
  const value = useContext(ScreenContext);
  if (!value) throw new Error('mnwui hooks only work inside a screen component');
  return value;
}

export type { Json };
