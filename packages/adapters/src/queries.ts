import { native, on } from '@mnwui/bridge';
import { hashKey, type Query, type QueryClient, type QueryKey, type QueryPersister } from '@tanstack/react-query';

const connected = new WeakSet<QueryClient>();

/**
 * Lets the query client of a web app share its data with the other screens, each of which has a
 * client of its own: what one screen fetched or changed shows on the others, a new screen starts with
 * it, and `invalidateQueries` reaches them all. Data must be JSON. Returns the client.
 */
export function shareQueries<C extends QueryClient>(client: C): C {
  if (connected.has(client)) return client;
  connected.add(client);
  const cache = client.getQueryCache();
  let isReceiving = false;
  /** Queries that end their fetch with data of another screen, and how old it is. */
  const taken = new WeakMap<Query<any, any, any, any>, number>();

  const receive = (key: QueryKey, data: string, updatedAt: number) => {
    isReceiving = true;
    try { client.setQueryData(key, JSON.parse(data), { updatedAt }); } finally { isReceiving = false; }
  };

  /** Stands before the network: a query without data takes what another screen has. */
  const persister: QueryPersister<any, any, any> = async (fetch, context, query) => {
    if (query.state.data === undefined) {
      const { entry } = (await native.store.getQuery({ hash: query.queryHash }).catch(() => undefined)) ?? {};
      if (entry) receive(query.queryKey, entry.data, entry.updatedAt);
      if (entry && !query.isStale()) {
        taken.set(query, entry.updatedAt);
        return JSON.parse(entry.data);
      }
    }
    return fetch(context as Parameters<typeof fetch>[0]);
  };

  const { queries, mutations, ...defaults } = client.getDefaultOptions();
  client.setDefaultOptions({
    ...defaults,
    // `navigator.onLine` says nothing reliable in a WebView, and offline a query would wait forever.
    queries: { networkMode: 'always', persister, ...queries },
    mutations: { networkMode: 'always', ...mutations },
  });

  cache.subscribe((event) => {
    if (isReceiving || event.type !== 'updated' || event.action.type !== 'success') return;
    const age = taken.get(event.query);
    if (age !== undefined) {
      taken.delete(event.query);
      event.query.setState({ dataUpdatedAt: age });
      return;
    }
    const { queryHash: hash, state } = event.query;
    const data = JSON.stringify(state.data);
    if (data !== undefined) void native.store.setQuery({ hash, data, updatedAt: state.dataUpdatedAt }).catch(() => {});
  });
  on('store.queryChanged', async ({ hash, updatedAt }) => {
    const known = cache.get(hash);
    if (!known || known.state.dataUpdatedAt >= updatedAt) return;
    const { entry } = await native.store.getQuery({ hash });
    if (entry) receive(known.queryKey, entry.data, entry.updatedAt);
  });

  const invalidate = client.invalidateQueries.bind(client);
  client.invalidateQueries = ((filters = {}, options) => {
    // A function cannot travel, so with a predicate the others hear of the queries it chose here.
    const keys = filters.predicate ? cache.findAll(filters).map((query) => query.queryKey) : [filters.queryKey ?? []];
    for (const key of keys) void native.store.invalidateQueries({ keyPrefix: hashKey(key) }).catch(() => {});
    return invalidate(filters, options);
  }) as typeof client.invalidateQueries;
  on('store.queriesInvalidated', ({ keyPrefix }) => void invalidate({ queryKey: JSON.parse(keyPrefix) }));
  on('session.changed', ({ loggedIn }) => { if (!loggedIn) client.clear(); });
  return client;
}
