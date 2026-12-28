import type { Json } from '@mnwui/bridge/contract';
import { useMemo, useState, type ReactNode } from 'react';
import {
  Router, RouterProvider, createMemoryRouter, createPath, parsePath, resolvePath,
  type Location, type Navigator, type RouteObject, type To,
} from 'react-router';
import { useScreenPlace, type Place, type PlaceControls } from './place.ts';

const toLocation = ({ url, state = null }: Place): Location => ({ pathname: '/', search: '', hash: '', ...parsePath(url), state, key: 'default' });

/**
 * Takes the place of `<BrowserRouter>`. `Link`, `useNavigate`, `useParams` and the rest of React
 * Router keep working, and going to another path opens a native screen.
 */
export function ScreenRouter({ children, basename }: { children: ReactNode; basename?: string }) {
  const [place, { go, back }] = useScreenPlace();
  const navigator = useMemo<Navigator>(() => ({
    createHref: (to) => (typeof to === 'string' ? to : createPath(to)),
    push: (to, state) => void go({ url: createPath(typeof to === 'string' ? parsePath(to) : to), state }),
    replace: (to, state) => void go({ url: createPath(typeof to === 'string' ? parsePath(to) : to), state }, { replace: true }),
    go: (delta) => { if (delta < 0) back(); },
  }), [go, back]);
  return <Router basename={basename} location={toLocation(place)} navigator={navigator}>{children}</Router>;
}

type DataRouter = ReturnType<typeof createMemoryRouter>;
const definitions = new WeakMap<object, { routes: RouteObject[]; basename?: string; active?: DataRouter }>();

/**
 * Takes the place of `createBrowserRouter`. The router starts when `ScreenRouterProvider` draws it,
 * because only then is it known where the screen is. From then on `router.navigate()` works anywhere.
 */
export function createScreenRouter(routes: RouteObject[], { basename }: { basename?: string } = {}): DataRouter {
  const definition: { routes: RouteObject[]; basename?: string; active?: DataRouter } = { routes, basename };
  const router = new Proxy({} as DataRouter, {
    get: (_, key) => (definition.active ? Reflect.get(definition.active, key) : key === 'routes' ? routes : key === 'basename' ? basename : undefined),
  });
  definitions.set(router, definition);
  return router;
}

export type ScreenRouterProviderProps =
  /** The array that `createBrowserRouter` takes, or `createRoutesFromElements(...)`. */
  | { routes: RouteObject[]; basename?: string; router?: undefined }
  /** From `createScreenRouter`. */
  | { router: DataRouter; routes?: undefined; basename?: undefined };

/** Takes the place of `<RouterProvider router={createBrowserRouter(routes)}>`, with loaders and actions. */
export function ScreenRouterProvider(props: ScreenRouterProviderProps) {
  const [place, controls] = useScreenPlace();
  const [router] = useState(() => {
    const definition = props.router && definitions.get(props.router);
    const { routes, basename } = definition ?? props.router ?? props;
    const active = startRouter(routes as RouteObject[], basename, place, controls);
    if (definition) definition.active = active;
    return active;
  });
  return <RouterProvider router={router} />;
}

type NavigateOptions = { replace?: boolean; state?: Json; formMethod?: string; fromRouteId?: string; relative?: 'route' | 'path' };

function startRouter(routes: RouteObject[], basename: string | undefined, place: Place, { go, back }: PlaceControls): DataRouter {
  const router = createMemoryRouter(routes, { basename, initialEntries: [toLocation(place)] });
  const navigate = router.navigate as (to: To | number | null, options?: NavigateOptions) => Promise<void>;

  router.navigate = (async (to: To | number | null, options: NavigateOptions = {}) => {
    if (typeof to === 'number') { if (to < 0) back(); return; }
    const isSubmission = options.formMethod !== undefined && options.formMethod.toLowerCase() !== 'get';
    // A submission runs the action here; where it redirects to is handled below.
    if (isSubmission || to === null) return navigate(to, options);
    const url = resolve(router, to, options, basename);
    if (go({ url, state: options.state }, options)) await navigate(to, { ...options, replace: true });
  }) as DataRouter['navigate'];

  // Redirects from loaders and actions do not go through `navigate`.
  let shown = router.state.location.pathname;
  const follow = ({ location, navigation }: Pick<DataRouter['state'], 'location' | 'navigation'>) => {
    if (navigation.state !== 'idle' || location.pathname === shown) return;
    shown = location.pathname;
    go({ url: createPath(location), state: location.state as Json }, { replace: true });
  };
  router.subscribe(follow);
  return router;
}

/** What React Router does with a relative link: `..` goes up one route, or one segment with `relative: 'path'`. */
function resolve(router: DataRouter, to: To, { fromRouteId, relative }: NavigateOptions, basename = '/'): string {
  const { location, matches } = router.state;
  const base = basename === '/' ? '' : basename.replace(/\/$/, '');
  const target = typeof to === 'string' ? parsePath(to) : { ...to };
  const last = fromRouteId === undefined ? matches.length : matches.findIndex((match) => match.route.id === fromRouteId) + 1;
  const parents = matches.slice(0, last).filter((match, index) => index === 0 || match.route.path);
  let from = parents.at(-1)?.pathname ?? '/';
  if (target.pathname === undefined) {
    from = location.pathname.slice(base.length) || '/';
  } else if (relative !== 'path' && target.pathname.startsWith('..')) {
    const segments = target.pathname.split('/');
    let index = parents.length - 1;
    for (; segments[0] === '..'; index--) segments.shift();
    target.pathname = segments.join('/');
    from = index >= 0 ? parents[index].pathnameBase : '/';
  } else if (relative === 'path') {
    from = location.pathname.slice(base.length) || '/';
  }
  const path = resolvePath(target, from);
  return createPath({ ...path, pathname: base + path.pathname });
}
