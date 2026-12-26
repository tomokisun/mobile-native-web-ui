import type { Json } from '@mnwui/bridge/contract';
import { useLayoutEffect, useState, type ComponentType, type ReactNode } from 'react';
import * as reactRouter from 'react-router';
import { useScreenPlace, type Place, type PlaceControls } from './place.ts';

export interface Location { pathname: string; search: string; hash: string; state?: unknown; key?: string }
export type To = string | Partial<Location>;
type Listener = (location: Location, action: 'PUSH') => void;

/** What apps use of the `history` package, version 4. */
export interface ScreenHistory {
  length: number;
  action: string;
  location: Location;
  createHref(to: To): string;
  push(to: To, state?: unknown): void;
  replace(to: To, state?: unknown): void;
  go(delta: number): void;
  goBack(): void;
  goForward(): void;
  block(): () => void;
  listen(listener: (location: Location, action: 'PUSH') => void): () => void;
}

const Router = reactRouter.Router as unknown as ComponentType<{ history: ScreenHistory; children?: ReactNode }>;
const toLocation = ({ url, state }: Place): Location => {
  const { pathname, search, hash } = new URL(url, 'https://mnwui.invalid');
  return { pathname, search, hash, state };
};
const toUrl = (to: To) => (typeof to === 'string' ? to : `${to.pathname ?? ''}${to.search ?? ''}${to.hash ?? ''}`);

function makeHistory() {
  const listeners = new Set<Listener>();
  let controls: PlaceControls | undefined;
  const go = (replace: boolean) => (to: To, state?: unknown) => {
    const { pathname, search, hash } = new URL(toUrl(to), `https://mnwui.invalid${history.location.pathname}${history.location.search}`);
    controls?.go({ url: pathname + search + hash, state: (typeof to === 'string' ? state : to.state ?? state) as Json }, { replace });
  };
  const history = {
    length: 1,
    action: 'POP',
    location: toLocation({ url: '/' }),
    createHref: toUrl,
    push: go(false),
    replace: go(true),
    go: (delta: number) => { if (delta < 0) controls?.back(); },
    goBack: () => controls?.back(),
    goForward() {},
    block: () => () => {},
    listen(listener: Listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    connect(place: Place, next: PlaceControls) {
      controls = next;
      const { url } = place;
      if (toUrl(history.location) === url) return false;
      history.location = toLocation(place);
      return true;
    },
    tell: () => listeners.forEach((listener) => listener(history.location, 'PUSH')),
  };
  return history;
}

/** There is one page per screen, so one history serves everything on it, also code outside React. */
const screenHistory = makeHistory();

/** Takes the place of `createBrowserHistory()` from the `history` package, version 4. */
export const createScreenHistory = (): ScreenHistory => screenHistory;

/** Takes the place of `<BrowserRouter>` and `<Router history>` of React Router 5. */
export function ScreenRouter({ children }: { children?: ReactNode; history?: unknown }) {
  const [place, controls] = useScreenPlace();
  // Before the first render below, which already reads the location.
  useState(() => screenHistory.connect(place, controls));
  useLayoutEffect(() => { if (screenHistory.connect(place, controls)) screenHistory.tell(); }, [place, controls]);
  return <Router history={screenHistory}>{children}</Router>;
}
