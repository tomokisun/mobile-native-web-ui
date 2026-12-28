import type { PendingWrite, QueryEntry, RenderParams } from '@mnwui/bridge';
import { installTestShell, type ShellHandlers, type TestShell } from '@mnwui/bridge/testing';
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  WriteRefused, defineScreen, defineWrite, query, queryClient, startApp, useInfiniteQuery, useLoaderData, useOnline, useQuery, useWaitingWrites,
  type ScreenDefinition, type Write,
} from '../src/index.ts';

const hash = '["news"]';

/** What the native side of the outbox does, for one page. */
function outbox() {
  let writes: PendingWrite[] = [];
  let shell: TestShell | undefined;
  const changed = () => setTimeout(() => shell?.send('outbox.changed', {}));
  const handlers: ShellHandlers['outbox'] = {
    add: (write) => { writes.push(write); changed(); },
    list: () => ({ writes }),
    take: () => ({ write: writes.find(({ error }) => error === undefined) }),
    finish: ({ id, outcome, error }) => {
      if (outcome === 'sent') writes = writes.filter((write) => write.id !== id);
      if (outcome === 'refused') writes = writes.map((write) => (write.id === id ? { ...write, error: error ?? '' } : write));
      changed();
    },
    retry: ({ id }) => { writes = writes.map(({ error, ...write }) => (write.id === id ? write : { ...write, error })); changed(); },
    remove: ({ id }) => { writes = writes.filter((write) => write.id !== id); changed(); },
  };
  return { handlers, connect: (to: TestShell) => { shell = to; }, get writes() { return writes; } };
}

async function start(screen: Partial<ScreenDefinition<any>>, handlers: ShellHandlers = {}, writes: Write[] = []) {
  document.body.innerHTML = '<div id="root"></div>';
  const shell = installTestShell(handlers, { platform: 'ios' });
  const definition = defineScreen({ route: '/', component: () => null, ...screen });
  await startApp({ screens: [{ pattern: '/', presentation: 'push', load: async () => ({ default: definition }) }], writes });
  return shell;
}

const render = (shell: TestShell, extra: Partial<RenderParams> = {}) =>
  act(() => shell.request('screen', 'render', { screenId: 's', url: '/', presentation: 'push', store: {}, ...extra }));
const text = () => document.getElementById('root')!.textContent;
const News = () => <p>{useLoaderData<string>()}</p>;

beforeEach(() => queryClient.clear());
afterEach(() => vi.useRealTimers());

it('knows whether there is a connection from the first frame on', async () => {
  const shell = await start({ component: () => <p>{useOnline() ? 'online' : 'offline'}</p> });
  await render(shell, { online: false });
  expect(text()).toBe('offline');
  await act(async () => shell.send('app.network', { online: true }));
  expect(text()).toBe('online');
});

it('asks the shell to save only the queries marked for it', async () => {
  const shell = await start({
    loader: () => ({ news: query(['news'], async () => 'n', { offline: true }), other: query(['other'], async () => 'o') }),
    component: function Both() {
      useQuery({ queryKey: ['hook'], queryFn: async () => 'h', meta: { offline: true } });
      return null;
    },
  });
  await render(shell);
  const marks = (method: string) => Object.fromEntries(shell.calls.filter((c) => c.method === method).map((c) => [c.params.hash, c.params.offline]));
  const expected = { [hash]: true, '["other"]': undefined, '["hook"]': true };
  await act(() => vi.waitFor(() => expect(marks('store.setQuery')).toEqual(expected)));
  expect(marks('store.getQuery')).toEqual(expected);
});

it('gives useQuery and useInfiniteQuery their saved data too', async () => {
  let online = false;
  const saved: Record<string, unknown> = { '["news"]': 'saved', '["old"]': 'outdated', '["list"]': { pages: ['a', 'b'], pageParams: [0, 1] } };
  const get = async <T,>(value: T) => { if (!online) throw new TypeError('Failed to fetch'); return value; };
  const shell = await start({
    component: function Hooks() {
      const news = useQuery({ queryKey: ['news'], queryFn: () => get('new'), meta: { offline: true } });
      const old = useQuery({ queryKey: ['old'], queryFn: () => get('new'), meta: { offline: true } });
      const plain = useQuery({ queryKey: ['plain'], queryFn: () => get('new') });
      const list = useInfiniteQuery({
        queryKey: ['list'], queryFn: ({ pageParam }) => get(`page${pageParam}`), initialPageParam: 0,
        getNextPageParam: (_, pages) => pages.length, meta: { offline: true },
      });
      return <p>{[news.data, old.data, plain.data, list.data?.pages].join()}</p>;
    },
  }, { store: { getQuery: ({ hash }) => ({ entry: hash in saved ? { hash, data: JSON.stringify(saved[hash]), updatedAt: hash === '["old"]' ? 0 : 1000 } : undefined }) } });
  // The device believes in a connection that does not work.
  await render(shell, { online: true });
  await act(() => vi.waitFor(() => expect(text()).toBe('saved,outdated,,a,b'), 2000));
  await act(() => vi.waitFor(() => expect(queryClient.isFetching()).toBe(0), 3000));
  expect(text()).toBe('saved,outdated,,a,b');

  online = true;
  await act(() => queryClient.refetchQueries());
  await vi.waitFor(() => expect(text()).toBe('new,new,new,page0,page1'));
});

it('does not show the saved data of the last user after a logout', async () => {
  let find!: (lookup: { entry: QueryEntry }) => void;
  const shell = await start({
    component: function News() {
      useQuery({ queryKey: ['news'], queryFn: () => new Promise<string>(() => {}), meta: { offline: true } });
      return null;
    },
  }, { store: { getQuery: () => new Promise((resolve) => { find = resolve; }) } });
  await render(shell);
  await act(async () => shell.send('session.changed', { loggedIn: false }));
  await act(async () => find({ entry: { hash, data: '"secret"', updatedAt: 1000 } }));
  expect(queryClient.getQueryData(['news'])).toBeUndefined();
});

it('fetches all saved pages again, not only the first', async () => {
  const entry = { hash: '["list"]', data: JSON.stringify({ pages: ['a', 'b'], pageParams: [0, 1] }), updatedAt: 1000 };
  const seen: string[] = [];
  const shell = await start({
    component: function List() {
      const { data } = useInfiniteQuery({
        queryKey: ['list'], queryFn: async ({ pageParam }) => { await new Promise((resolve) => setTimeout(resolve, 50)); return `page${pageParam}`; },
        initialPageParam: 0, getNextPageParam: (_, pages) => pages.length, meta: { offline: true },
      });
      if (data) seen.push(data.pages.join());
      return null;
    },
  }, { store: { getQuery: () => ({ entry }) } });
  await render(shell);
  await act(() => vi.waitFor(() => expect(seen.at(-1)).toBe('page0,page1')));
  expect(new Set(seen)).toEqual(new Set(['a,b', 'page0,page1']));
});

it('gives the data of a query that is only there sometimes', async () => {
  const loader = () => ({ news: text() ? undefined : query(['news'], async () => 'n') });
  const shell = await start({ loader, component: function Maybe() { const { news } = useLoaderData<typeof loader>(); return <p>{news?.toUpperCase()}</p>; } });
  await render(shell);
  expect(text()).toBe('N');
});

it('opens with old saved data and fetches it again when the connection is back', async () => {
  let online = false;
  const fetcher = vi.fn(async () => { if (!online) throw new TypeError('Failed to fetch'); return 'new'; });
  const entry: QueryEntry = { hash, data: '"saved"', updatedAt: 1000 };
  const shell = await start({ loader: () => query(['news'], fetcher, { offline: true }), component: News }, { store: { getQuery: () => ({ entry }) } });
  expect(await render(shell, { online: false })).toMatchObject({ ok: true });
  expect(text()).toBe('saved');
  await vi.waitFor(() => expect(queryClient.isFetching()).toBe(0), 2000);
  expect(text()).toBe('saved');

  online = true;
  await act(async () => shell.send('app.network', { online }));
  await vi.waitFor(() => expect(text()).toBe('new'));
});

it('shows invalidated data only when nothing newer comes', async () => {
  const entry: QueryEntry = { hash, data: '"outdated"', updatedAt: 0 };
  const open = async (fetcher: () => Promise<string>, online: boolean) => {
    queryClient.clear();
    const shell = await start({ loader: () => query(['news'], fetcher, { offline: true }), component: News }, { store: { getQuery: () => ({ entry }) } });
    await render(shell, { online });
    return text();
  };
  expect(await open(async () => 'fresh', true)).toBe('fresh');
  expect(await open(() => new Promise(() => {}), false)).toBe('outdated');
  // A connection that is there but does not work.
  expect(await open(async () => { throw new TypeError('Failed to fetch'); }, true)).toBe('outdated');
  expect(await open(() => new Promise(() => {}), true)).toBe('outdated');
}, 10_000);

it('keeps writes until the server has them, in order and with the same id', async () => {
  const box = outbox();
  let online = false;
  const received: [string, string][] = [];
  const attempts: string[] = [];
  const onSent = vi.fn();
  const comment = defineWrite<{ text: string }>({
    name: 'comment',
    send: async ({ text }, { id }) => {
      attempts.push(id);
      if (!online) throw new TypeError('Failed to fetch');
      received.push([id, text]);
    },
    onSent,
  });
  const shell = await start({ component: () => <p>{useWaitingWrites(comment).map(({ params }) => params.text).join()}</p> }, { outbox: box.handlers }, [comment]);
  box.connect(shell);
  await render(shell, { online });
  shell.send('screen.appear', {});

  const a = await comment.send({ text: 'a' });
  const b = await comment.send({ text: 'b' });
  await act(() => vi.waitFor(() => expect(attempts.length).toBeGreaterThan(0)));
  await vi.waitFor(() => expect(text()).toBe('a,b'));
  expect(new Set(attempts)).toEqual(new Set([a]));

  online = true;
  await act(async () => shell.send('app.network', { online }));
  await vi.waitFor(() => expect(received).toEqual([[a, 'a'], [b, 'b']]));
  await vi.waitFor(() => expect(text()).toBe(''));
  expect(onSent).toHaveBeenCalledTimes(2);
});

it('sets a refused write aside for the user and goes on with the next', async () => {
  const box = outbox();
  let accepts = false;
  const answers: Record<string, () => unknown> = {
    refused: () => { if (!accepts) throw new WriteRefused('too long'); },
    response: () => new Response(null, { status: 422 }),
    axios: () => { throw Object.assign(new Error('gone'), { response: { status: 410 } }); },
    fine: () => new Response(null, { status: 201 }),
  };
  const write = defineWrite<string>({ name: 'write', send: async (kind) => answers[kind]() });
  let shown: ReturnType<typeof useWaitingWrites> = [];
  const shell = await start({ component: () => { shown = useWaitingWrites(); return null; } }, { outbox: box.handlers }, [write]);
  box.connect(shell);
  await render(shell);
  shell.send('screen.appear', {});
  for (const kind of Object.keys(answers)) await write.send(kind);
  await act(() => vi.waitFor(() => expect(shown.map(({ params, error }) => [params, error])).toEqual([
    ['refused', 'too long'], ['response', 'HTTP 422'], ['axios', 'gone'],
  ])));

  accepts = true;
  await act(async () => { await shown[0].retry(); await shown[1].discard(); });
  await act(() => vi.waitFor(() => expect(shown.map(({ params }) => params)).toEqual(['axios'])));
});

it('tries again by itself while the server is in trouble, and later each time', async () => {
  vi.useFakeTimers();
  const box = outbox();
  const status = vi.fn(async () => new Response(null, { status: 503 }));
  const write = defineWrite<null>({ name: 'write', send: status });
  const shell = await start({}, { outbox: box.handlers }, [write]);
  box.connect(shell);
  shell.send('screen.appear', {});
  await write.send(null);
  await vi.advanceTimersByTimeAsync(900);
  expect(status).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(200);
  expect(status).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1000);
  expect(status).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1000);
  expect(status).toHaveBeenCalledTimes(3);

  // A page out of view leaves the sending to the one in view.
  shell.send('screen.disappear', {});
  await vi.advanceTimersByTimeAsync(120_000);
  expect(status).toHaveBeenCalledTimes(3);
  status.mockResolvedValue(new Response(null, { status: 200 }));
  shell.send('screen.appear', {});
  await vi.advanceTimersByTimeAsync(0);
  expect(box.writes).toEqual([]);
});

it('gives up on a request without an answer', async () => {
  vi.useFakeTimers();
  const box = outbox();
  let signal: AbortSignal | undefined;
  const write = defineWrite<null>({ name: 'write', send: (_, context) => { signal ??= context.signal; return new Promise(() => {}); } });
  const shell = await start({}, { outbox: box.handlers }, [write]);
  box.connect(shell);
  shell.send('screen.appear', {});
  await write.send(null);
  await vi.advanceTimersByTimeAsync(30_000);
  expect(signal?.aborted).toBe(true);
  expect(shell.calls.find((c) => c.method === 'outbox.finish')?.params.outcome).toBe('retry');
  expect(box.writes).toHaveLength(1);
});

it('sends at once in a shell without an outbox, and reports a failure', async () => {
  const send = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
  const write = defineWrite<null>({ name: 'write', send });
  document.body.innerHTML = '<div id="root"></div>';
  installTestShell({}, { platform: 'ios', capabilities: {} });
  await startApp({ screens: [], writes: [write] });
  await expect(write.send(null)).rejects.toThrow('Failed to fetch');
  await expect(defineWrite<null>({ name: 'other', send }).send(null)).rejects.toMatchObject({ code: 'unknown_write' });
});

it('stops sending when the user changes', async () => {
  const box = outbox();
  let signal: AbortSignal | undefined;
  const write = defineWrite<null>({ name: 'write', send: (_, context) => { signal ??= context.signal; return new Promise(() => {}); } });
  const shell = await start({}, { outbox: box.handlers }, [write]);
  shell.send('screen.appear', {});
  await write.send(null);
  await vi.waitFor(() => expect(signal).toBeDefined());
  shell.send('session.changed', { loggedIn: true });
  expect(signal?.aborted).toBe(true);
});
