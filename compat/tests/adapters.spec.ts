import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import type { NativeShell } from './shell.ts';

/** The `count`th screen since the start, which has to be at `url`. */
const opened = async (shell: NativeShell, url: string, count = 2): Promise<Page> => {
  await expect.poll(() => shell.urls.length).toBe(count);
  expect(shell.urls.at(-1)).toBe(url);
  return shell.top;
};
const has = (page: Page, text: string) => expect(page.locator('p, button', { hasText: text }).first()).toHaveText(text);
const calls = (shell: NativeShell, method: string) => shell.calls.filter((call) => call.method === method).length;

test('React Router: the routes of a web app', async ({ shell }) => {
  const home = await shell.open('/rr');
  await home.getByText('tab two').click();
  await has(home, 'tab two');
  expect(shell.stack).toHaveLength(1);

  await home.getByText('item').click();
  const item = await opened(shell, '/rr/items/3?from=home');
  await has(item, 'item 3 ?from=home note none');
  await item.getByText('back').click();
  await expect.poll(() => shell.stack.length).toBe(1);
  await expect(home.locator('p')).toHaveText('tab two');

  await home.getByText('with state').click();
  await has(await opened(shell, '/rr/items/4', 3), 'item 4 note hi');
  expect(calls(shell, 'navigation.replace')).toBe(0);
});

test('React Router: <Navigate> replaces the screen', async ({ shell }) => {
  await shell.open('/rr/old');
  await has(await opened(shell, '/rr/items/9'), 'item 9 note none');
  expect(shell.stack).toHaveLength(1);
});

test('React Router: loaders, actions and redirects of a data router', async ({ shell }) => {
  const home = await shell.open('/data-router');
  await has(home, 'home no query');
  await home.getByText('query', { exact: true }).click();
  await has(home, 'home ?q=1');
  await home.getByText('item', { exact: true }).click();
  const item = await opened(shell, '/data-router/items/5');
  await has(item, 'item 5');
  await item.getByText('sibling').click();
  await opened(shell, '/data-router/items/new', 3);
});

test('React Router: an action that redirects', async ({ shell }) => {
  const page = await shell.open('/data-router/items/new');
  await page.getByLabel('name').fill('lamp');
  await page.getByText('create').click();
  await has(await opened(shell, '/data-router/items/lamp'), 'item lamp');
  expect(shell.stack).toHaveLength(1);
});

test('React Router: a loader that redirects', async ({ shell }) => {
  await shell.open('/data-router/private');
  await has(await opened(shell, '/data-router/items/login'), 'item login');
  expect(shell.stack).toHaveLength(1);
});

test('TanStack Router', async ({ shell }) => {
  const home = await shell.open('/tsr');
  await home.getByRole('button', { name: 'tab two' }).click();
  await expect(home.locator('p')).toHaveText('tab two');
  await home.getByText('item').click();
  const item = await opened(shell, '/tsr/items/3');
  await has(item, 'item 3');
  await item.getByText('back').click();
  await expect.poll(() => shell.stack.length).toBe(1);
  // The router is still usable after it was left.
  await home.getByText('item').click();
  await has(await opened(shell, '/tsr/items/3', 3), 'item 3');
});

test('TanStack Router: redirects', async ({ shell }) => {
  await shell.open('/tsr/old');
  await has(await opened(shell, '/tsr/items/9'), 'item 9');
  expect(shell.stack).toHaveLength(1);
});

test('wouter', async ({ shell }) => {
  const home = await shell.open('/wouter');
  await home.getByText('tab two').click();
  await has(home, 'search tab=two');
  await home.getByText('item').click();
  await has(await opened(shell, '/wouter/items/3'), 'item 3');
});

test('Next.js: client components', async ({ shell }) => {
  const page = await shell.open('/next/1');
  await has(page, 'id 1 path /next/1 tab none');
  await has(page, 'pages /next/[id] 1 none');
  await has(page, 'env ok');
  await has(page, 'dynamic ok');
  await expect(page.getByAltText('pixel')).toHaveAttribute('width', '10');
  await page.getByText('tab two').click();
  await has(page, 'id 1 path /next/1 tab two');
  await page.getByText('link').click();
  await has(await opened(shell, '/next/2?tab=x'), 'id 2 path /next/2 tab x');
  await shell.top.getByText('back').click();
  await expect.poll(() => shell.stack.length).toBe(1);
});

test('stores: Zustand, Redux and Jotai have the same value on every screen', async ({ shell }) => {
  const first = await shell.open('/stores/1');
  for (const name of ['zustand', 'user', 'redux', 'jotai', 'alone']) await first.getByRole('button', { name }).click();
  await first.getByText('next').click();
  const second = await opened(shell, '/stores/2');
  for (const text of ['zustand 1', 'user taro', 'redux 1', 'jotai 1', 'alone 0']) await has(second, text);
  for (const name of ['zustand', 'user', 'redux', 'jotai']) await second.getByRole('button', { name }).click();
  for (const text of ['zustand 2', 'user none', 'redux 2', 'jotai 2', 'alone 1']) await has(first, text);
});

test('an API at a path of the web app, and a query client shared by the screens', async ({ shell, context }) => {
  const todos = ['one'];
  const requests: string[] = [];
  await context.route('https://api.example.test/**', async (route) => {
    const request = route.request();
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*, Authorization' };
    if (request.method() === 'OPTIONS') return route.fulfill({ headers });
    const { pathname } = new URL(request.url());
    requests.push(`${request.method()} ${pathname} ${request.headers().authorization}`);
    if (pathname === '/v1/api/echo') return route.fulfill({ headers, body: request.postData()! });
    if (request.method() === 'POST') todos.push(request.postData()!);
    return route.fulfill({ headers, json: todos });
  });

  const first = await shell.open('/api-screen/1');
  await has(first, 'todos one');
  await has(first, 'axios ok');
  await first.getByText('next').click();
  const second = await opened(shell, '/api-screen/2');
  await has(second, 'todos one');
  await has(second, 'axios ok');
  // The second screen took the data of the first.
  expect(requests.sort()).toEqual(['GET /v1/api/todos Bearer shell-token', 'POST /v1/api/echo Bearer shell-token']);

  await second.getByRole('button', { name: 'add' }).click();
  for (const page of [second, first]) await has(page, 'todos one, todo 2');
  await second.getByRole('button', { name: 'set' }).click();
  await has(first, 'todos optimistic');
});

test('a screen goes to one place at a time, and nowhere while another one covers it', async ({ shell }) => {
  const login = await shell.open('/twice/login');
  const paths = () => shell.calls.filter((call) => call.method.startsWith('navigation.')).map((call) => `${call.method} ${call.params.url ?? ''}`.trim());

  await login.getByRole('button', { name: 'double' }).click();
  await has(await opened(shell, '/twice/app'), 'app');
  await shell.top.getByText('back').click();
  await expect.poll(() => shell.stack.length).toBe(1);
  expect(paths()).toEqual(['navigation.push /twice/app', 'navigation.pop']);

  // The same place again, after coming back.
  await login.getByRole('button', { name: 'open' }).click();
  await expect.poll(() => shell.stack.length).toBe(2);
  await login.waitForTimeout(1200);
  expect(shell.urls).not.toContain('/twice/late');
  await shell.top.getByText('back').click();
  await expect.poll(() => shell.stack.length).toBe(1);

  await login.getByRole('button', { name: 'login' }).click();
  await expect.poll(() => shell.stack.length === 1 && shell.top !== login).toBe(true);
  expect(paths().filter((path) => path.startsWith('navigation.replace'))).toEqual(['navigation.replace /twice/app']);
});
