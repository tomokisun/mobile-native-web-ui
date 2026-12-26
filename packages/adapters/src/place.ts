import { appState, useNavigation, useRoute, useScreenState } from '@mnwui/react';
import type { Json } from '@mnwui/bridge/contract';
import { on } from '@mnwui/bridge';
import { useEffect, useMemo, useSyncExternalStore } from 'react';

/** Where a screen is, as a web router sees it. */
export interface Place {
  /** Path, query and hash. */
  url: string;
  /** What the router keeps with a history entry, `navigate(url, { state })`. */
  state?: Json;
}

export interface PlaceControls {
  /**
   * Goes to `next`. The same path stays on this screen (filters, tabs, `#hash`) and returns true.
   * Any other path is another screen: the shell opens it, and this one stays as it is.
   */
  go(next: Place, options?: { replace?: boolean }): boolean;
  back(): void;
}

const pathOf = (url: string) => new URL(url, 'https://mnwui.invalid').pathname;
/** A new screen has its own JS context, so the state for it travels through the shared store. */
const stateKey = (url: string) => `mnwui.adapters.state:${url}`;

/** A WebView shows one screen, so every router hook on the page reads the same place. */
let shown: { screenId: string; place: Place } | undefined;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Another screen covers this one. On the web its components would be gone. */
let isCovered = false;
/** Where this screen is going, until it got there or came back. */
let target: string | undefined;
on('screen.disappear', () => { isCovered = true; });
on('screen.appear', () => { isCovered = false; target = undefined; });

/** Where an address the page opens leads inside the app, also with the `#/path` of a hash router. */
function innerUrl(input: string | URL | undefined): string | undefined {
  if (!input) return undefined;
  const { origin, pathname, search, hash } = new URL(input, location.href);
  if (origin !== new URL(location.href).origin) return undefined;
  if (hash.startsWith('#/')) return hash.slice(1);
  // A file in the bundle is not a screen.
  return pathname === '/' || /\.\w+$/.test(pathname) ? undefined : pathname + search + hash;
}

let opener: PlaceControls | undefined;
/** `window.open('/items/1')` makes a new tab on the web, and a screen here. */
function catchWindows(controls: PlaceControls): void {
  if (!opener) {
    const open = window.open.bind(window);
    window.open = (input, ...rest) => {
      const url = innerUrl(input);
      if (url === undefined) return open(input, ...rest);
      opener!.go({ url });
      return null;
    };
  }
  opener = controls;
}

/**
 * One screen is one history entry. Going back always leaves the screen, whatever changed in its
 * query, so that the back button in the bar and the swipe do what `navigate(-1)` does.
 */
export function useScreenPlace(): [Place, PlaceControls] {
  const { screenId, url } = useRoute();
  const nav = useNavigation();
  // Survives hibernation, unlike the URL the shell opened the screen with.
  const [kept, keep] = useScreenState<Place | null>('mnwui.adapters.place', null);
  if (shown?.screenId !== screenId) shown = { screenId, place: kept ?? { url, state: appState.get<Json>(stateKey(url)) } };
  const place = useSyncExternalStore(subscribe, () => shown!.place);

  useEffect(() => {
    if (appState.get(stateKey(url)) === undefined) return;
    keep(shown!.place);
    void appState.set(stateKey(url), null);
  }, [keep, url]);

  const controls = useMemo<PlaceControls>(() => ({
    go(next, { replace } = {}) {
      if (pathOf(next.url) === pathOf(shown!.place.url)) {
        shown!.place = next;
        keep(next);
        listeners.forEach((listener) => listener());
        return true;
      }
      // A guard and a handler often go to the same place at once, and a covered screen may still have
      // a request running that ends with a navigation. Both would open a screen too many.
      if (isCovered || target === next.url) return false;
      const { url } = next;
      target = url;
      const settled = () => { if (target === url) target = undefined; };
      if (next.state !== undefined && next.state !== null) void appState.set(stateKey(next.url), next.state);
      (replace ? nav.replace(url) : nav.push(url)).then(settled, (error) => { settled(); throw error; });
      return false;
    },
    back: () => void nav.pop(),
  }), [keep, nav]);
  useEffect(() => catchWindows(controls), [controls]);
  return [place, controls];
}
