import { offline, status } from '@mnwui/testing';
import { closeScreen, openScreen } from '@mnwui/testing/screen';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test } from 'vitest';
import { loggedIn, shop } from './situations';

afterEach(closeScreen);

test('商品を描き、ヘッダーに名前を出す', async () => {
  const item = await openScreen('/items/2', shop);
  expect(item.title).toBe('マグカップ');
  expect(screen.getByText('2400円')).toBeTruthy();
});

test('カートに入れる', async () => {
  const item = await openScreen('/items/2', loggedIn);
  await userEvent.click(screen.getByText('カートに入れる'));
  expect(await screen.findByText('1点')).toBeTruthy();
  expect(item.calls('ui.toast')).toMatchObject([{ message: 'カートに入れました' }]);
});

test('ログインしていなければ、ログインしてから入れる', async () => {
  const item = await openScreen('/items/2', shop);
  await userEvent.click(screen.getByText('カートに入れる'));
  expect(await screen.findByText('1点')).toBeTruthy();
  expect(item.calls('session.login')).toHaveLength(1);
});

test('通信が切れたら知らせ、つながれば入れ直せる', async () => {
  const item = await openScreen('/items/2', { ...loggedIn, api: { ...shop.api, 'POST /cart': offline } });
  await item.change({
    native: { ui: { alert: () => { void item.change({ api: { 'POST /cart': { count: 1 } } }); return { id: 'retry' }; } } },
  });
  await userEvent.click(screen.getByText('カートに入れる'));
  expect(await screen.findByText('1点')).toBeTruthy();
  expect(item.calls('ui.alert')[0].title).toBe('カートに入れられませんでした');
});

test('開いたレビュー画面の結果を出す', async () => {
  const item = await openScreen('/items/2', shop);
  await userEvent.click(screen.getByText('レビューを書く'));
  expect(item.opened).toEqual([{ url: '/items/2/review', presentation: 'modal' }]);
  await item.closeOpened({ stars: 5, text: '丈夫' });
  expect(screen.getByText('★5')).toBeTruthy();
});

test('ヘッダーのボタンで共有する', async () => {
  const item = await openScreen('/items/2', shop);
  await item.press('共有');
  expect(item.calls('device.share')).toEqual([{ url: 'https://example.com/items/2' }]);
});

test('商品がなければ、エラー画面になる', async () => {
  await expect(openScreen('/items/2', { api: { 'GET /items/2': status(404) } })).rejects.toMatchObject({ code: 'loader_failed', message: 'HTTP 404' });
});
