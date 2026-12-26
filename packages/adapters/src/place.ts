import { appState, useNavigation, useRoute, useScreenState } from '@mnwui/react';
import type { Json } from '@mnwui/bridge/contract';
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
      if (next.state !== undefined && next.state !== null) void appState.set(stateKey(next.url), next.state);
      void (replace ? nav.replace(next.url) : nav.push(next.url));
      return false;
    },
    back: () => void nav.pop(),
  }), [keep, nav]);
  return [place, controls];
}
