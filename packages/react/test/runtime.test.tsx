import { BridgeError, type QueryEntry, type RenderParams } from '@mnwui/bridge';
import { installTestShell, type ShellHandlers, type TestShell } from '@mnwui/bridge/testing';
import { act, useEffect, useState } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import {
  Link, List, defineScreen, native, query, queryClient, startApp, useAppState, useLoaderData, useNativeEvent, useNavigation, useRoute, useScreenLifecycle, useScreenOptions,
  useQuery, useScreenState, type ScreenDefinition,
} from '../src/index.ts';

const entry = (screen: ScreenDefinition<any>) => ({ pattern: screen.route, presentation: 'push' as const, load: async () => ({ default: screen }) });

async function start(screen: ScreenDefinition<any>, handlers: ShellHandlers = {}): Promise<TestShell> {
  document.body.innerHTML = '<div id="root"></div>';
  const shell = installTestShell(handlers, { platform: 'ios' });
  await startApp({ screens: [entry(screen)] });
  return shell;
}

const params = (extra: Partial<RenderParams> = {}): RenderParams =>
  ({ screenId: 's1', url: '/items/7?tab=a', presentation: 'push', store: {}, ...extra });
const render = (shell: TestShell, extra?: Partial<RenderParams>) => shell.request('screen', 'render', params(extra));
const text = () => document.getElementById('root')!.textContent;

beforeEach(() => queryClient.clear());

it('renders loader data and reports ready', async () => {
  const loader = ({ params }: { params: Record<string, string> }) => query(['item', params.id], async () => ({ name: `Item ${params.id}` }));
  const shell = await start(defineScreen({
    route: '/items/:id', loader,
    component: function Item() {
      const item = useLoaderData<typeof loader>();
      const { query } = useRoute();
      useScreenOptions({ title: item.name });
      return <p>{item.name} {query.get('tab')}</p>;
    },
  }));
  expect(shell.events[0].topic).toBe('runtime.ready');

  const reply = await render(shell);
  expect(reply).toMatchObject({ ok: true, value: { url: '/items/7?tab=a' } });
  expect(text()).toBe('Item 7 a');
  // The bar is set before ready so the push starts with the right title.
  expect(shell.calls.find((c) => c.method === 'screen.setOptions')?.params).toEqual({ title: 'Item 7' });
  // The result is shared with the other WebViews.
  expect(shell.calls.find((c) => c.method === 'store.setQuery')?.params).toMatchObject({ hash: '["item","7"]', data: '{"name":"Item 7"}' });
});

it('draws shared data without fetching and follows updates from other screens', async () => {
  const fetcher = vi.fn(async () => 'network');
  let entry = { hash: '["a"]', data: '"shared"', updatedAt: Date.now() };
  const shell = await start(defineScreen({
    route: '/items/:id', loader: () => query(['a'], fetcher), component: () => <p>{useLoaderData<string>()}</p>,
  }), { store: { getQuery: () => ({ entry }) } });
  await render(shell);
  expect(text()).toBe('shared');
  expect(fetcher).not.toHaveBeenCalled();

  entry = { ...entry, data: '"newer"', updatedAt: entry.updatedAt + 1 };
  await act(async () => shell.send('store.queryChanged', { hash: entry.hash, updatedAt: entry.updatedAt }));
  await vi.waitFor(() => expect(text()).toBe('newer'));
  expect(shell.calls.some((c) => c.method === 'store.setQuery')).toBe(false);
});

it('calls and hears the modules an app adds', async () => {
  const shell = await start(defineScreen({
    route: '/items/:id',
    component: function Item() {
      const [found, setFound] = useState('');
      useNativeEvent('everything.changed', ({ name }) => setFound(name));
      return <button onClick={async () => setFound((await native.everything.make()).name)}>{found}</button>;
    },
  }), { everything: { make: () => ({ name: 'made' }) } });
  await render(shell);
  await act(async () => document.querySelector('button')!.click());
  expect(text()).toBe('made');
  await act(async () => shell.send('everything.changed', { name: 'sent' }));
  expect(text()).toBe('sent');
});

it('is ready with its first frame, however late, unless it is hidden', async () => {
  const screen = defineScreen({ route: '/items/:id', component: () => <p>late</p> });
  const frame = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((run) => Number(setTimeout(run, 120, 0)));
  const hidden = vi.spyOn(document, 'hidden', 'get');
  try {
    hidden.mockReturnValue(false);
    expect(await render(await start(screen))).toMatchObject({ value: { frameVia: 'raf' } });
    hidden.mockReturnValue(true);
    expect(await render(await start(screen))).toMatchObject({ value: { frameVia: 'timeout' } });
  } finally {
    frame.mockRestore();
    hidden.mockRestore();
  }
});

it('reports loader failures and can render again', async () => {
  let fail = true;
  const shell = await start(defineScreen({
    route: '/items/:id', loader: async () => { if (fail) throw new Error('offline'); return 'ok'; }, component: () => <p>{useLoaderData()}</p>,
  }));
  expect(await render(shell)).toMatchObject({ ok: false, error: { code: 'loader_failed', message: 'offline' } });
  fail = false;
  expect(await render(shell)).toMatchObject({ ok: true });
  expect(text()).toBe('ok');
});

it('reports a component that throws on its first render', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const shell = await start(defineScreen({ route: '/items/:id', component: () => { throw new Error('boom'); } }));
  expect(await render(shell)).toMatchObject({ ok: false, error: { code: 'render_failed', message: 'boom' } });
  expect(shell.events.at(-1)).toMatchObject({ topic: 'runtime.error', payload: { name: 'Error', message: 'boom' } });
});

it('reports errors nothing caught', async () => {
  const shell = await start(defineScreen({ route: '/items/:id', component: () => null }));
  const reported = () => shell.events.filter(({ topic }) => topic === 'runtime.error').map(({ payload }) => payload);
  dispatchEvent(new ErrorEvent('error', { message: 'ResizeObserver loop completed with undelivered notifications.' }));
  expect(reported()).toEqual([]);
  const error = new TypeError('no such thing');
  dispatchEvent(new ErrorEvent('error', { error, message: error.message }));
  expect(reported()).toContainEqual({ name: 'TypeError', message: 'no such thing', stack: error.stack });
});

it('draws the skeleton only when the loader is slow', async () => {
  let finish!: (value: string) => void;
  const shell = await start(defineScreen({
    route: '/items/:id', loader: () => new Promise<string>((r) => { finish = r; }),
    component: () => <p>{useLoaderData()}</p>, skeleton: () => <i>...</i>,
  }));
  const done = render(shell);
  await vi.waitFor(() => expect(shell.events.at(-1)?.topic).toBe('screen.fallback'));
  expect(text()).toBe('...');
  finish('data');
  await done;
  expect(text()).toBe('data');
});

it('saves and restores state, fields included', async () => {
  const screen = defineScreen({
    route: '/items/:id',
    component: function Form() {
      const [count, setCount] = useScreenState('count', 0);
      return <><button onClick={() => setCount((c) => c + 1)}>{count}</button><input name="memo" /><input name="pin" type="password" /></>;
    },
  });
  const shell = await start(screen);
  await render(shell);
  await act(async () => document.querySelector('button')!.click());
  document.querySelector<HTMLInputElement>('[name=memo]')!.value = 'hello';
  document.querySelector<HTMLInputElement>('[name=pin]')!.value = '1234';
  const { value: state } = await shell.request('screen', 'captureState') as any;
  expect(state).toEqual({ scrollY: 0, values: { count: 1 }, fields: { memo: 'hello' } });

  const restored = await start(screen);
  await render(restored, { state });
  expect(document.querySelector('button')!.textContent).toBe('1');
  expect(document.querySelector<HTMLInputElement>('[name=memo]')!.value).toBe('hello');
});

it('never saves a password, even while it is shown', async () => {
  const shell = await start(defineScreen({
    route: '/items/:id',
    component: () => <><input name="pin" type="password" /><input name="code" autoComplete="one-time-code" /><input name="card" autoComplete="billing cc-number" /><input name="memo" /></>,
  }));
  await render(shell);
  document.querySelector<HTMLInputElement>('[name=pin]')!.type = 'text';
  for (const input of document.querySelectorAll('input')) input.value = input.name;
  expect(await shell.request('screen', 'captureState')).toMatchObject({ value: { fields: { memo: 'memo' } } });
  expect((await shell.request('screen', 'captureState') as any).value.fields).toEqual({ memo: 'memo' });
});

it('fetches again for the user who logs in', async () => {
  let user = 'a';
  const fetches: ((name: string) => void)[] = [];
  const shell = await start(defineScreen({
    route: '/items/:id', loader: () => query(['me'], async () => user),
    component: function Me() {
      const late = useQuery({ queryKey: ['late'], queryFn: () => new Promise<string>((resolve) => { fetches.push(resolve); }) });
      return <p>{useLoaderData<string>()} {late.data}</p>;
    },
  }));
  await render(shell);
  expect(text()).toBe('a ');
  queryClient.setQueryData(['unseen'], 'of a');

  user = 'b';
  await act(async () => shell.send('session.changed', { loggedIn: true }));
  await vi.waitFor(() => expect(text()).toBe('b '));
  expect(queryClient.getQueryData(['unseen'])).toBeUndefined();
  // What was asked for as the last user does not count, however late it arrives.
  await vi.waitFor(() => expect(fetches).toHaveLength(2));
  await act(async () => { fetches[1]('new'); fetches[0]('old'); });
  await vi.waitFor(() => expect(text()).toBe('b new'));
});

it('reports the last input at once when the app is left', async () => {
  const shell = await start(defineScreen({ route: '/items/:id', component: () => <input name="memo" /> }));
  await render(shell);
  const states = () => shell.events.filter((e) => e.topic === 'screen.state');
  shell.send('app.state', { state: 'inactive' });
  expect(states()).toHaveLength(0);

  const memo = document.querySelector<HTMLInputElement>('[name=memo]')!;
  memo.value = 'keep';
  memo.dispatchEvent(new Event('input', { bubbles: true }));
  shell.send('app.state', { state: 'inactive' });
  expect(states().map((e) => e.payload)).toMatchObject([{ fields: { memo: 'keep' } }]);
  shell.send('app.state', { state: 'background' });
  expect(states()).toHaveLength(1);
});

it('gives the loader the saved values of a restored screen', async () => {
  const loader = vi.fn(async () => null);
  const screen = defineScreen({ route: '/items/:id', loader, component: () => null });
  await render(await start(screen));
  expect(loader).toHaveBeenLastCalledWith(expect.objectContaining({ restored: undefined }));
  await render(await start(screen), { state: { scrollY: 0, values: { oldest: 40 }, fields: {} } });
  expect(loader).toHaveBeenLastCalledWith(expect.objectContaining({ restored: { oldest: 40 } }));
});

it('leaves rows out of view for later only while a screen opens at its top', async () => {
  const { dataset } = document.documentElement;
  let whileRendering: string | undefined;
  const screen = defineScreen({ route: '/items/:id', component: () => { whileRendering = dataset.opening; return <p>row</p>; } });
  const shell = await start(screen);
  await render(shell);
  expect(whileRendering).toBe('');
  expect(dataset.opening).toBe('');
  shell.send('screen.focus', {});
  expect(dataset.opening).toBeUndefined();

  await render(await start(screen), { state: { scrollY: 300, values: {}, fields: {} } });
  expect(whileRendering).toBeUndefined();
});

it('delivers bar buttons, the back guard and refresh to the latest handlers', async () => {
  const pressed: number[] = [];
  const refresh = vi.fn();
  const shell = await start(defineScreen({
    route: '/items/:id',
    component: function Edit() {
      const [n, setN] = useScreenState('n', 0);
      useScreenOptions({
        rightButtons: [{ id: 'add', title: 'Add', onPress: () => { pressed.push(n); setN(n + 1); } }],
        onBack: () => n === 0, onRefresh: refresh,
      });
      return null;
    },
  }));
  await render(shell);
  expect(shell.calls.find((c) => c.method === 'screen.setOptions')?.params).toEqual({ rightButtons: [{ id: 'add', title: 'Add' }], pullToRefresh: true });
  expect(shell.calls).toContainEqual({ method: 'navigation.setBackGuard', params: { enabled: true } });
  expect(await shell.request('screen', 'confirmBack')).toMatchObject({ value: { allow: true } });
  await act(async () => shell.send('screen.buttonPress', { id: 'add' }));
  await act(async () => shell.send('screen.buttonPress', { id: 'add' }));
  expect(pressed).toEqual([0, 1]);
  expect(await shell.request('screen', 'confirmBack')).toMatchObject({ value: { allow: false } });
  await shell.request('screen', 'refresh');
  expect(refresh).toHaveBeenCalledOnce();
});

it('resolves push with the result of the opened screen', async () => {
  let result: unknown;
  const shell = await start(defineScreen({
    route: '/items/:id',
    component: function Opener() {
      const nav = useNavigation();
      return <><button onClick={async () => { result = await nav.push('/pick'); }}>pick</button><Link to="/a">a</Link><List.Row to="/b">b</List.Row></>;
    },
  }), { navigation: { push: () => ({ screenId: 's2' }) } });
  await render(shell);
  document.querySelector('button')!.click();
  await vi.waitFor(() => expect(shell.calls.at(-1)).toMatchObject({ method: 'navigation.push', params: { url: '/pick' } }));
  await new Promise((r) => setTimeout(r));
  shell.send('navigation.result', { screenId: 's2', url: '/pick', result: { id: 3 } });
  await vi.waitFor(() => expect(result).toEqual({ id: 3 }));

  document.querySelector('a')!.click();
  document.querySelector<HTMLButtonElement>('.mnwui-row')!.click();
  expect(shell.calls.filter((c) => c.method === 'navigation.push').map((c) => c.params.url)).toEqual(['/pick', '/a', '/b']);
});

it('hears of notifications that arrive and that were tapped', async () => {
  const heard: unknown[] = [];
  const shell = await start(defineScreen({
    route: '/items/:id',
    component: function Listener() {
      useScreenLifecycle({ onNotification: (n) => heard.push(['received', n.title]), onNotificationOpen: (n) => heard.push(['opened', n.data]) });
      return null;
    },
  }));
  await render(shell);
  shell.send('notifications.received', { id: 'n1', title: 't', data: {} });
  shell.send('notifications.opened', { id: 'n1', url: '/items/7', data: { url: '/items/7' } });
  expect(heard).toEqual([['received', 't'], ['opened', { url: '/items/7' }]]);
});

it('starts from the shared state and follows it', async () => {
  const shell = await start(defineScreen({
    route: '/items/:id',
    component: function Cart() {
      const [count, setCount] = useAppState('cart', 0);
      return <button onClick={() => { void setCount((n) => n + 1); void setCount((n) => n + 1); }}>{count}</button>;
    },
  }));
  await render(shell, { store: { cart: 2 } });
  expect(text()).toBe('2');
  await act(async () => shell.send('store.changed', { key: 'cart', value: 5 }));
  expect(text()).toBe('5');
  await act(async () => document.querySelector('button')!.click());
  expect(shell.calls.at(-1)).toEqual({ method: 'store.set', params: { key: 'cart', value: 7 } });
});

it('lets WebKit count the bars on iOS', async () => {
  document.head.innerHTML = '<meta name="viewport" content="width=device-width, viewport-fit=cover, interactive-widget=resizes-content">';
  await start(defineScreen({ route: '/items/:id', component: () => null }));
  expect(document.querySelector<HTMLMetaElement>('meta[name=viewport]')!.content).toBe('width=device-width, interactive-widget=resizes-content');
});

it('tells iOS while a finger is on something that moves sideways', async () => {
  const shell = await start(defineScreen({
    route: '/items/:id',
    component: () => <><input type="range" /><div data-mnwui-pan-x=""><b>handle</b></div><p>text</p></>,
  }));
  await render(shell);
  // Every app started by the tests above listens on the same document.
  const pans = () => shell.events.filter((event) => event.topic === 'screen.pan').map((event) => event.payload.active)
    .filter((active, i, all) => active !== all[i - 1]);
  const touch = (type: string, selector: string) =>
    document.querySelector(selector)!.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), { touches: [] }));
  touch('touchstart', 'p');
  touch('touchend', 'p');
  expect(pans()).toEqual([]);
  for (const selector of ['input', 'b']) {
    touch('touchstart', selector);
    touch('touchend', selector);
  }
  expect(pans()).toEqual([true, false, true, false]);
});

it('replaces a screen that redirects before it is on the stack', async () => {
  let isOnStack = false;
  const replace = vi.fn(() => { if (!isOnStack) throw new BridgeError('not_visible', ''); return {}; });
  const shell = await start(defineScreen({
    route: '/items/:id',
    component: function Redirect() {
      const nav = useNavigation();
      useEffect(() => void nav.replace('/login'), [nav]);
      return null;
    },
  }), { navigation: { replace } });
  await render(shell);
  expect(replace).toHaveBeenCalledTimes(1);
  isOnStack = true;
  shell.send('screen.appear', {});
  await vi.waitFor(() => expect(replace).toHaveBeenCalledTimes(2));
});

it('keeps drawing the data on screen after a logout, and fetches it again', async () => {
  let name = 'first';
  const loader = () => query(['me'], async () => ({ name }));
  const shell = await start(defineScreen({
    route: '/items/:id', loader,
    component: function Me() {
      const me = useLoaderData<typeof loader>();
      const [count, setCount] = useScreenState('count', 0);
      return <button onClick={() => setCount(count + 1)}>{me.name} {count}</button>;
    },
  }));
  await render(shell);
  queryClient.setQueryData(['elsewhere'], 'secret');
  name = 'second';
  await act(async () => {
    shell.send('session.changed', { loggedIn: false });
    document.querySelector('button')!.click();
  });
  await vi.waitFor(() => expect(text()).toBe('second 1'));
  expect(queryClient.getQueryData(['elsewhere'])).toBeUndefined();
  expect(shell.events.some((e) => e.topic === 'screen.failed')).toBe(false);
});

it('takes the screen down when stopped', async () => {
  document.body.innerHTML = '<div id="root"></div>';
  const value = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  const shell = installTestShell({}, { platform: 'ios', osVersion: '26.0' });
  const eventsOfFocus = () => {
    const before = shell.events.length;
    const input = document.body.appendChild(document.createElement('input'));
    input.focus();
    input.remove();
    return shell.events.length - before;
  };
  // Those of the tests before, which nobody stopped.
  const others = eventsOfFocus();
  const stop = await startApp({ screens: [entry(defineScreen({ route: '/items/:id', component: () => <input /> }))] });
  await render(shell);
  expect(eventsOfFocus()).toBeGreaterThan(others);
  stop();
  expect(eventsOfFocus()).toBe(others);
  expect(document.body.innerHTML).toBe('<div id="root"></div>');
  expect(document.documentElement.dataset.ios26).toBeUndefined();
  expect(Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')).toEqual(value);
});

it('looks for no covered field once the screen is down', async () => {
  await start(defineScreen({ route: '/items/:id', component: () => null }));
  const { startTyping } = await import('../src/typing.ts');
  // Those of the tests before listen too, and only their timers may be left.
  const timersOfFocus = (isStarted: boolean) => {
    vi.useFakeTimers();
    const stop = new AbortController();
    try {
      if (isStarted) startTyping(stop.signal);
      const input = document.body.appendChild(document.createElement('input'));
      input.focus();
      const before = vi.getTimerCount();
      stop.abort();
      input.remove();
      return { before, after: vi.getTimerCount() };
    } finally {
      vi.useRealTimers();
    }
  };
  const others = timersOfFocus(false).after;
  const { before, after } = timersOfFocus(true);
  expect(before).toBeGreaterThan(others);
  expect(after).toBe(others);
});

it('ripples where an Android button is pressed, but not when the finger scrolls', async () => {
  await start(defineScreen({ route: '/items/:id', component: () => null }));
  const { startRipples } = await import('../src/ui/ripple.ts');
  vi.useFakeTimers();
  const stop = new AbortController();
  startRipples(stop.signal);
  try {
    document.body.innerHTML = '<button class="mnwui-button"><span>押す</span></button>';
    const button = document.querySelector('button')!;
    const send = (type: string) => button.firstElementChild!.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: 12, clientY: 8 }));

    send('pointerdown');
    send('pointercancel');
    vi.advanceTimersByTime(500);
    expect(button.dataset.mnwuiRipple).toBeUndefined();

    send('pointerdown');
    vi.advanceTimersByTime(100);
    expect(button.dataset.mnwuiRipple).toBe('in');
    expect(button.style.getPropertyValue('--mnwui-ripple-at')).toBe('12px 8px');
    vi.advanceTimersByTime(2000);
    expect(button.dataset.mnwuiRipple).toBe('in');
    send('pointerup');
    expect(button.dataset.mnwuiRipple).toBe('out');
    vi.advanceTimersByTime(150);
    expect(button.dataset.mnwuiRipple).toBeUndefined();

    // A quick tap still shows the whole ripple.
    send('pointerdown');
    send('pointerup');
    expect(button.dataset.mnwuiRipple).toBe('in');
    vi.advanceTimersByTime(225);
    expect(button.dataset.mnwuiRipple).toBe('out');
  } finally {
    stop.abort();
    vi.useRealTimers();
  }
});

it('tells ui.css which look the system has', async () => {
  const { dataset } = document.documentElement;
  const shell = await start(defineScreen({
    route: '/items/:id',
    component: function Item() {
      useScreenOptions({ largeTitle: true });
      return null;
    },
  }));
  expect(dataset.ios26).toBeUndefined();
  await render(shell);
  expect(dataset.largeTitle).toBe('');

  installTestShell({}, { platform: 'ios', osVersion: '26.1' });
  await startApp({ screens: [] });
  expect(dataset.ios26).toBe('');
  delete dataset.ios26;
  delete dataset.largeTitle;
});

it('keeps a row marked until the screen it opened closes', async () => {
  const shell = await start(defineScreen({ route: '/items/:id', component: () => <List.Row to="/items/8">次</List.Row> }), {
    navigation: { push: () => ({ screenId: 's2' }) },
  });
  await render(shell);
  const row = document.querySelector('button')!;
  await act(async () => row.click());
  expect(row.dataset.opened).toBe('');
  await act(async () => shell.send('navigation.result', { screenId: 's2', url: '/items/8' }));
  await vi.waitFor(() => expect(row.dataset.opened).toBeUndefined());
});

it('tells the iOS shell the background of the page before it is ready', async () => {
  const shell = await start(defineScreen({ route: '/items/:id', component: () => null }));
  document.body.style.backgroundColor = 'rgb(242, 242, 247)';
  await render(shell);
  document.body.style.backgroundColor = '';
  const topics = shell.events.map((e) => e.topic);
  expect(shell.events[topics.indexOf('screen.background')]).toMatchObject({ payload: { color: '#f2f2f7', dark: false } });
  expect(topics.indexOf('screen.background')).toBeLessThan(topics.indexOf('screen.ready'));
});

it('starts the loader of a preloaded route when a link to it is touched', async () => {
  const fetcher = vi.fn(async () => 'detail');
  const detail = defineScreen({ route: '/items/:id', loader: ({ params }) => query(['item', params.id], fetcher), component: () => null });
  const plain = defineScreen({ route: '/plain', loader: () => query(['plain'], fetcher), component: () => null });
  const home = defineScreen({
    route: '/', component: () => <><List><List.Row to="/items/3">row</List.Row></List><Link to="/plain">plain</Link><Link to="https://example.com/items/4">web</Link></>,
  });
  document.body.innerHTML = '<div id="root"></div>';
  const shell = installTestShell({}, { platform: 'ios' });
  await startApp({ screens: [entry(home), { ...entry(detail), preload: true }, entry(plain)] });
  await render(shell, { url: '/' });

  for (const link of document.querySelectorAll('a, button')) link.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  await vi.waitFor(() => expect(shell.calls.find((c) => c.method === 'store.setQuery')?.params).toMatchObject({ hash: '["item","3"]' }));
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it('asks the shell to draw the screen while a finger stays on its link', async () => {
  const detail = defineScreen({ route: '/items/:id', component: () => null });
  const home = defineScreen({ route: '/', component: () => <Link to="/items/3" presentation="sheet">3</Link> });
  document.body.innerHTML = '<div id="root"></div>';
  const shell = installTestShell({}, { platform: 'ios' });
  await startApp({ screens: [entry(home), { ...entry(detail), preload: true }] });
  await render(shell, { url: '/' });
  const link = document.querySelector('a')!;
  const prepared = () => shell.calls.filter((c) => c.method === 'navigation.prepare').map((c) => c.params);

  link.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  dispatchEvent(new PointerEvent('pointercancel'));
  await new Promise((resolve) => { setTimeout(resolve, 80); });
  expect(prepared()).toEqual([]);

  link.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  await vi.waitFor(() => expect(prepared()).toEqual([{ url: '/items/3', presentation: 'sheet' }]));
});

it('takes data that another screen fetched meanwhile', async () => {
  let entry: QueryEntry | undefined;
  const shell = await start(defineScreen({
    route: '/items/:id', loader: () => query(['b'], () => new Promise<string>(() => {})), component: () => <p>{useLoaderData<string>()}</p>,
  }), { store: { getQuery: () => ({ entry }) } });
  const done = render(shell);
  await vi.waitFor(() => expect(queryClient.isFetching()).toBe(1));
  entry = { hash: '["b"]', data: '"theirs"', updatedAt: Date.now() };
  await act(async () => shell.send('store.queryChanged', { hash: '["b"]', updatedAt: Date.now() }));
  await done;
  expect(text()).toBe('theirs');
});
