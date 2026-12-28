// The public API of @mnwui/adapters. Written by `npm run api`; do not edit.

// ---- @mnwui/adapters/react-router ----

export function ScreenRouter({ children, basename }: {
  children: ReactNode;
  basename?: string;
}): import("react").JSX.Element;
export function ScreenRouterProvider(props: ScreenRouterProviderProps): import("react").JSX.Element;
export type ScreenRouterProviderProps = {
  routes: RouteObject[];
  basename?: string;
  router?: undefined;
} | {
  router: DataRouter;
  routes?: undefined;
  basename?: undefined;
};
export function createScreenRouter(routes: RouteObject[], { basename }?: {
  basename?: string;
}): DataRouter;

// Not exported, but part of the above
type DataRouter = ReturnType<typeof createMemoryRouter>;

// ---- @mnwui/adapters/react-router-5 ----

export interface Location {
  pathname: string;
  search: string;
  hash: string;
  state?: unknown;
  key?: string;
}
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
export function ScreenRouter({ children }: {
  children?: ReactNode;
  history?: unknown;
}): import("react").JSX.Element;
export type To = string | Partial<Location>;
export const createScreenHistory: () => ScreenHistory;

// ---- @mnwui/adapters/routers ----

export function routerAdapter(): Plugin;

// ---- @mnwui/adapters/tanstack-router ----

export function ScreenRouterProvider<R extends AnyRouter>({ router }: {
  router: R;
}): import("react").JSX.Element;

// ---- @mnwui/adapters/wouter ----

export function ScreenRouter({ children, base }: {
  children: ReactNode;
  base?: string;
}): import("react").JSX.Element;

// ---- @mnwui/adapters/next ----

export function nextAdapter(): Plugin;

// ---- @mnwui/adapters/next/link ----

export type Href = string | {
  pathname?: string | null;
  query?: string | Record<string, unknown> | null;
  search?: string;
  hash?: string;
};
export interface LinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  href: Href;
  as?: Href;
  replace?: boolean;
  scroll?: boolean;
  shallow?: boolean;
  prefetch?: boolean | 'auto' | null;
  passHref?: boolean;
  legacyBehavior?: boolean;
  locale?: string | false;
  onNavigate?: (event: {
    preventDefault(): void;
  }) => void;
  ref?: Ref<HTMLAnchorElement>;
}
export default function Link({ href, as, replace, scroll: _s, shallow: _h, prefetch: _p, passHref: _r, legacyBehavior: _l, locale: _o, onNavigate, onClick, ...rest }: LinkProps): import("react").JSX.Element;

// ---- @mnwui/adapters/next/navigation ----

export const useParams: <T extends Record<string, string | string[]> = Record<string, string | string[]>>() => T;
export const usePathname: () => string;
export function useRouter(): {
  push: (href: string, _options?: NavigateOptions) => undefined;
  replace: (href: string, _options?: NavigateOptions) => undefined;
  back: () => void;
  forward(): void;
  refresh: () => undefined;
  prefetch(): void;
};
export function useSearchParams(): URLSearchParams;

// Not exported, but part of the above
type NavigateOptions = {
  scroll?: boolean;
};

// ---- @mnwui/adapters/next/router ----

declare const _default: {
  events: {
    on(): void;
    off(): void;
    emit(): void;
  };
};
export function useRouter(): {
  push: (href: Href, _as?: Href, _options?: object) => Promise<boolean>;
  replace: (href: Href, _as?: Href, _options?: object) => Promise<boolean>;
  back: () => void;
  prefetch: () => Promise<void>;
  reload: () => undefined;
  query: {
    [x: string]: string | string[];
  };
  pathname: string;
  asPath: string;
  route: string;
  basePath: string;
  isReady: boolean;
  isFallback: boolean;
  isPreview: boolean;
  events: {
    on(): void;
    off(): void;
    emit(): void;
  };
  beforePopState(): void;
};

// ---- @mnwui/adapters/next/image ----

export interface ImageProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'alt'> {
  src: string | StaticImage | {
    default: StaticImage;
  };
  alt: string;
  width?: number | `${number}`;
  height?: number | `${number}`;
  fill?: boolean;
  loader?: (args: {
    src: string;
    width: number;
    quality?: number;
  }) => string;
  quality?: number | `${number}`;
  priority?: boolean;
  preload?: boolean;
  placeholder?: string;
  blurDataURL?: string;
  unoptimized?: boolean;
  onLoadingComplete?: unknown;
  overrideSrc?: string;
  ref?: Ref<HTMLImageElement>;
}
export default function Image({ src, fill, loader, quality, priority, preload, style, width, height, loading, placeholder: _p, blurDataURL: _b, unoptimized: _u, onLoadingComplete: _o, overrideSrc: _s, ...rest }: ImageProps): import("react").JSX.Element;

// Not exported, but part of the above
type StaticImage = {
  src: string;
  width?: number;
  height?: number;
};

// ---- @mnwui/adapters/next/dynamic ----

export default function dynamic<P extends object>(load: () => Promise<Module<P>>, { loading: Loading }?: DynamicOptions): ComponentType<P>;

// Not exported, but part of the above
interface DynamicOptions {
  loading?: ComponentType<any>;
  ssr?: boolean;
}
type Module<P> = ComponentType<P> | {
  default: ComponentType<P>;
};

// ---- @mnwui/adapters/next/head ----

export default function Head(): null;

// ---- @mnwui/adapters/next/font ----

export interface NextFont {
  className: string;
  variable: string;
  style: {
    fontFamily: string;
    fontWeight?: number;
    fontStyle?: string;
  };
}
export default function localFont(options: FontOptions): NextFont;
export const googleFont: (name: string) => (options?: FontOptions) => NextFont;

// Not exported, but part of the above
interface FontOptions {
  weight?: string | string[];
  style?: string | string[];
  variable?: string;
  fallback?: string[];
  display?: string;
  src?: string | {
    path: string;
    weight?: string;
    style?: string;
  }[];
  declarations?: {
    prop: string;
    value: string;
  }[];
}

// ---- @mnwui/adapters/next/page ----

export function nextPage(Page: ComponentType<any> & {
  getLayout?(page: ReactElement): ReactNode;
}): ComponentType;

// ---- @mnwui/adapters/stores ----

export interface DispatchStore<S> {
  getState(): S;
  dispatch(action: {
    type: string;
    payload: Partial<S>;
  }): unknown;
  subscribe(listener: () => void): () => void;
}
export interface SettableStore<S> {
  getState(): S;
  setState(partial: Partial<S>): void;
  subscribe(listener: () => void): () => void;
}
export function shareStore<S extends object>(name: string, store: SettableStore<S> | DispatchStore<S>, keys: (keyof S & string)[]): () => void;
export function sharedReducer<S, A extends {
  type: string;
}>(reducer: (state: S | undefined, action: A) => S): (state: S | undefined, action: A) => S;
export function sharedStorage<T>(): {
  getItem: (key: string, initial: T) => T;
  setItem: (key: string, value: T) => void;
  removeItem: (key: string) => void;
  subscribe: (key: string, callback: (value: T) => void, initial: T) => () => void;
};

// ---- @mnwui/adapters/queries ----

export function shareQueries<C extends QueryClient>(client: C): C;

// ---- @mnwui/adapters/api ----

export interface ApiOptions {
  auth?: boolean;
}
export function connectApi(servers: Record<string, string>, { auth }?: ApiOptions): void;
