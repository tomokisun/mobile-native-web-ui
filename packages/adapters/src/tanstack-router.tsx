import type { Json } from '@mnwui/bridge/contract';
import { RouterProvider, createHistory, type AnyRouter, type HistoryLocation } from '@tanstack/react-router';
import { useState } from 'react';
import { useScreenPlace, type Place, type PlaceControls } from './place.ts';

/** Takes the place of `<RouterProvider>`. Going to another path opens a native screen. */
export function ScreenRouterProvider<R extends AnyRouter>({ router }: { router: R }) {
  const [place, controls] = useScreenPlace();
  const [history] = useState(() => createScreenHistory(place, controls));
  return <RouterProvider router={router as AnyRouter} history={history} />;
}

function toLocation(url: string, state: object = {}): HistoryLocation {
  const { pathname, search, hash } = new URL(url, 'https://mnwui.invalid');
  return { href: pathname + search + hash, pathname, search, hash, state: { ...state, __TSR_index: 0 } };
}

function createScreenHistory(opened: Place, { go, back }: PlaceControls) {
  let location = toLocation(opened.url, opened.state as object | undefined);
  const change = (replace: boolean) => (url: string, state: Record<string, unknown>) => {
    // The router's own keys belong to this history.
    const own = Object.fromEntries(Object.entries(state ?? {}).filter(([key]) => key !== 'key' && !key.startsWith('__')));
    const next: Place = { url, state: Object.keys(own).length > 0 ? own as Json : undefined };
    // This page goes away with a replace. Until then it has to be at the new place,
    // or a redirect in `beforeLoad` would load the old one and redirect again.
    if (go(next, { replace }) || replace) location = toLocation(url, state);
  };
  return createHistory({
    getLocation: () => location,
    getLength: () => 1,
    pushState: change(false),
    replaceState: change(true),
    go: (delta) => { if (delta < 0) back(); },
    back,
    forward: () => {},
    createHref: (path) => path,
  });
}
