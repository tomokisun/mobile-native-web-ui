import { native, on } from '@mnwui/bridge';
import { QueryClient, hashKey, onlineManager, type QueryKey } from '@tanstack/react-query';

/** What a loader returns for server data: a key shared by all WebViews and how to fetch it. */
export interface QuerySpec<T = unknown> {
  queryKey: QueryKey;
  queryFn: () => Promise<T>;
  staleTime?: number;
  meta?: { offline?: boolean };
}

export interface QueryOptions {
  /** How long the data counts as fresh, in milliseconds. */
  staleTime?: number;
  /** Saves the data on the device, so that the screen opens without a connection, also after the app was closed. */
  offline?: boolean;
}

/** How long a screen waits for data it knows to be out of date before it shows the saved copy. */
const SAVED_DELAY = 3_000;

const specs = new WeakSet<object>();

export function query<T>(key: QueryKey, fn: () => Promise<T>, { offline, ...options }: QueryOptions = {}): QuerySpec<T> {
  const spec: QuerySpec<T> = { queryKey: key, queryFn: fn, ...options, ...(offline && { meta: { offline } }) };
  specs.add(spec);
  return spec;
}

export const isQuerySpec = (value: unknown): value is QuerySpec => typeof value === 'object' && value !== null && specs.has(value);

export const queryClient = new QueryClient({
  defaultOptions: {
    // The shell owns connectivity errors, and a server can answer while the device counts as offline.
    queries: { staleTime: 30_000, networkMode: 'always', retry: 1, retryDelay: 500, refetchOnWindowFocus: false, refetchOnReconnect: true },
    mutations: { networkMode: 'always' },
  },
});

let applyingShared = false;

/** Puts data that came from the shared cache into this WebView without echoing it back. */
function applyShared(key: QueryKey, data: string, updatedAt: number): void {
  applyingShared = true;
  try { queryClient.setQueryData(key, JSON.parse(data), { updatedAt }); } finally { applyingShared = false; }
}

/**
 * Resolves once the query has data: from this WebView, then the shared native cache, then
 * the network. Stale shared data is good enough for the first frame; the mounted observer
 * refetches it. Saved data that was invalidated only stands in when the network does not answer.
 */
export async function ensureQuery(spec: QuerySpec): Promise<void> {
  if (queryClient.getQueryData(spec.queryKey) !== undefined) return;
  const { entry } = (await native.store.getQuery({ hash: hashKey(spec.queryKey), offline: spec.meta?.offline }).catch(() => undefined)) ?? {};
  // Another WebView may have asked first, and its answer is as good.
  if (!entry) return void await Promise.race([queryClient.fetchQuery(spec), arrival(hashKey(spec.queryKey))]);
  if (entry.updatedAt === 0 && onlineManager.isOnline()) {
    await Promise.race([
      queryClient.fetchQuery(spec).catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, SAVED_DELAY)),
    ]);
    if (queryClient.getQueryData(spec.queryKey) !== undefined) return;
  }
  applyShared(spec.queryKey, entry.data, entry.updatedAt);
}

/** Resolves once this WebView's cache has data for the query. */
function arrival(hash: string): Promise<void> {
  const cache = queryClient.getQueryCache();
  return new Promise((resolve) => {
    const unsubscribe = cache.subscribe(({ query }) => {
      if (query.queryHash !== hash) return;
      if (query.state.data !== undefined) resolve();
      else if (query.state.status !== 'error') return;
      unsubscribe();
    });
  });
}

/** Marks matching queries stale in every WebView and drops them from the shared cache. */
export function invalidateQueries(keyPrefix: QueryKey): Promise<void> {
  void native.store.invalidateQueries({ keyPrefix: hashKey(keyPrefix) });
  return queryClient.invalidateQueries({ queryKey: keyPrefix });
}

/** Connects this WebView's query cache to the shared one. */
export function startQuerySync(): void {
  const cache = queryClient.getQueryCache();
  cache.subscribe((event) => {
    if (applyingShared || event.type !== 'updated' || event.action.type !== 'success') return;
    const { queryHash: hash, state, meta } = event.query;
    const data = JSON.stringify(state.data);
    if (data !== undefined) void native.store.setQuery({ hash, data, updatedAt: state.dataUpdatedAt, offline: meta?.offline === true || undefined }).catch(() => {});
  });
  on('store.queryChanged', async ({ hash, updatedAt }) => {
    const known = cache.get(hash);
    if (!known || known.state.dataUpdatedAt >= updatedAt) return;
    const { entry } = await native.store.getQuery({ hash });
    if (entry) applyShared(known.queryKey, entry.data, entry.updatedAt);
  });
  on('store.queriesInvalidated', ({ keyPrefix }) => void queryClient.invalidateQueries({ queryKey: JSON.parse(keyPrefix) }));
  on('session.changed', async ({ loggedIn }) => {
    if (!loggedIn) return queryClient.clear();
    // Someone else may have logged in. What is on screen stays until its new data is there.
    queryClient.removeQueries({ type: 'inactive' });
    await queryClient.cancelQueries();
    await queryClient.invalidateQueries();
  });
}
