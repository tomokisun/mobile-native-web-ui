import { defineScreen, defineWrite, supports, useOnline, useWaitingWrites } from '@mnwui/react';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { fails, inOrder, offline, slow, status, type Situation } from '../src/index.ts';
import { closeScreen, openScreen } from '../src/screen.ts';

const situation: Situation = { api: { 'GET /items/:id': ({ params }: any) => ({ name: `商品${params.id}` }) } };
const message = async (text: string) => vi.waitFor(() => expect(screen.getByRole('status').textContent).toBe(text));

afterEach(closeScreen);

it('draws a screen with the bar it set', async () => {
  const item = await openScreen('/items/7', situation);
  expect(screen.getByText('商品7')).toBeTruthy();
  expect(item.title).toBe('商品7');
  expect(item.options.pullToRefresh).toBe(true);
});

it('forgets the screen before', async () => {
  const first = await openScreen('/items/1', { ...situation, store: { cart: 3 } });
  await first.press('その他', '買う');
  expect(first.calls('store.set')).toEqual([{ key: 'cart', value: 4 }]);
  const second = await openScreen('/items/1', { api: { 'GET /items/1': { name: '別' } } });
  expect(second.title).toBe('別');
  expect(document.body.textContent).toContain('カート0');
  // One subscription to the cache, not one for each screen so far.
  expect(second.calls('store.setQuery')).toHaveLength(1);
});

it('answers native dialogs, harmlessly unless told', async () => {
  const item = await openScreen('/items/1', { ...situation, api: { ...situation.api, 'DELETE /items/1': status(204) } });
  await item.press('削除');
  expect(item.calls('ui.alert')[0].title).toBe('削除しますか');
  expect(item.closed).toBeUndefined();
  await item.change({ native: { ui: { alert: { id: 'delete' } } }, api: { 'DELETE /items/1': {} } });
  await item.press('削除');
  await vi.waitFor(() => expect(item.closed).toEqual({ result: 'deleted' }));
});

it('gives the result of an opened screen', async () => {
  const item = await openScreen('/items/1', situation);
  await userEvent.click(screen.getByText('色を選ぶ'));
  expect(item.opened).toEqual([{ url: '/colors', presentation: 'modal' }]);
  await item.closeOpened('赤');
  await message('色は赤');
});

it('plays failures of the server and the device', async () => {
  await expect(openScreen('/items/1', { api: { 'GET /items/1': offline } })).rejects.toMatchObject({ code: 'loader_failed', message: 'Failed to fetch' });
  await expect(openScreen('/items/1', { api: {} })).rejects.toThrow('No reply for GET /items/1');

  const item = await openScreen('/items/1', {
    api: { ...situation.api, 'DELETE /items/1': status(500) },
    native: { ui: { alert: { id: 'delete' } }, device: { getPosition: fails('denied') } },
  });
  await item.press('削除');
  await message('HTTP 500');
  await userEvent.click(screen.getByText('現在地'));
  await message('denied');
});

it('refreshes the token after a 401', async () => {
  const seen: string[] = [];
  const api = { 'GET /items/1': ({ headers }: any) => { seen.push(headers.authorization); return headers.authorization === 'Bearer new' ? { name: '本' } : status(401); } };
  const item = await openScreen('/items/1', { api, session: { token: 'old', refreshed: 'new' } });
  expect(item.title).toBe('本');
  expect(seen).toEqual(['Bearer old', 'Bearer new']);
  await expect(openScreen('/items/1', { api, session: { token: 'old', refreshed: null } })).rejects.toThrow('HTTP 401');
});

it('logs in, or not', async () => {
  const item = await openScreen('/items/1', { ...situation, session: { login: false } });
  await userEvent.click(screen.getByText('ログイン'));
  await message('ログインしない');
  await item.change({ session: { login: 'token' } });
  await userEvent.click(screen.getByText('ログイン'));
  await message('ログインした');
});

it('asks before going back and keeps state through hibernation', async () => {
  const item = await openScreen('/items/1', situation);
  await userEvent.type(screen.getByLabelText('メモ'), 'あ');
  expect(await item.back()).toBe(false);
  await item.hibernate();
  expect(screen.getByLabelText<HTMLInputElement>('メモ').value).toBe('あ');
  await userEvent.clear(screen.getByLabelText('メモ'));
  expect(await item.back()).toBe(true);
  expect(item.closed).toEqual({});
});

it('refetches when pulled, with replies in order', async () => {
  const item = await openScreen('/items/1', { api: { 'GET /items/1': inOrder({ name: '古い' }, slow(5, { name: '新しい' })) } });
  expect(item.title).toBe('古い');
  await item.pullToRefresh();
  await vi.waitFor(() => expect(item.title).toBe('新しい'));
});

it('says what is in the bar when a button is not', async () => {
  const item = await openScreen('/items/1', situation);
  await expect(item.press('保存')).rejects.toThrow('No "保存" in the bar. It has: 削除, その他');
  await expect(item.press('その他')).rejects.toThrow("press('その他', '買う')");
});

it('has the modules an app adds once they have a reply', async () => {
  const Speaker = () => <p role="status">{String(supports('everything.make'))}</p>;
  const screens = [{ pattern: '/', presentation: 'push' as const, load: async () => ({ default: defineScreen({ route: '/', component: Speaker }) }) }];
  await openScreen('/', { screens });
  await message('false');
  await openScreen('/', { screens, native: { everything: { make: { name: 'made' } } } });
  await message('true');
});

it('gives fetch back', async () => {
  const real = globalThis.fetch;
  await openScreen('/items/1', situation);
  expect(globalThis.fetch).not.toBe(real);
  closeScreen();
  expect(globalThis.fetch).toBe(real);
});

it('keeps writes while there is no connection', async () => {
  const like = defineWrite({ name: 'like', send: (id: string) => fetch(`https://api.example.com/likes/${id}`, { method: 'PUT' }) });
  const Likes = () => <><p role="status">{useOnline() ? 'online' : 'offline'} {useWaitingWrites(like).length}</p><button onClick={() => void like.send('1')}>like</button></>;
  const screens = [{ pattern: '/', presentation: 'push' as const, load: async () => ({ default: defineScreen({ route: '/', component: Likes }) }) }];
  const sent: string[] = [];
  const likes = await openScreen('/', { screens, writes: [like], online: false, api: { 'PUT /likes/:id': ({ params }: any) => { sent.push(params.id); return {}; } } });
  await message('offline 0');
  await userEvent.click(screen.getByText('like'));
  await message('offline 1');
  expect(sent).toEqual([]);
  await likes.change({ online: true });
  await message('online 0');
  expect(sent).toEqual(['1']);
});
