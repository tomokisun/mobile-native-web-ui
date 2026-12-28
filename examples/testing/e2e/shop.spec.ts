import { fails, offline, slow } from '@mnwui/testing';
import { loggedIn, shop } from '../test/situations';
import { expect, test } from './test';

test('一覧から商品を開き、カートに入れて戻る', async ({ app }) => {
  const list = await app.start('/', loggedIn);
  await list.getByText('マグカップ').click();
  const item = await app.waitForScreen('/items/2');
  await item.getByText('カートに入れる').click();
  await expect(item.getByText('1点')).toBeVisible();

  await app.back();
  await app.waitForScreen('/');
  await app.screen.getByText('コーヒー豆').click();
  // The cart is shared by all screens.
  await expect((await app.waitForScreen('/items/1')).getByText('1点')).toBeVisible();
});

test('レビューを書くと、元の画面に出る', async ({ app }) => {
  await app.start('/items/2', shop);
  await app.screen.getByText('レビューを書く').click();
  const review = await app.waitForScreen('/items/2/review');
  expect(app.urls).toEqual(['/', '/items/2', '/items/2/review']);

  await review.getByLabel('感想').fill('丈夫');
  expect(await app.back()).toBe(false);
  await app.press('送る');
  await expect((await app.waitForScreen('/items/2')).getByText('丈夫')).toBeVisible();
});

test('通信が切れたらエラー画面になり、やり直せる', async ({ app }) => {
  await app.start('/', { ...shop, api: { ...shop.api, 'GET /items/2': offline } });
  await app.screen.getByText('マグカップ').click();
  await app.waitForScreen('/items/2');
  await expect.poll(() => app.failure?.code).toBe('loader_failed');

  await app.change({ api: { 'GET /items/2': { id: '2', name: 'マグカップ', price: 2400 } } });
  await app.retry();
  await expect(app.screen.getByText('2400円')).toBeVisible();
  expect(app.failure).toBeUndefined();
});

test('ログインをやめたら、カートに入れない', async ({ app }) => {
  const item = await app.start('/items/2', { ...shop, session: { login: false } });
  await item.getByText('カートに入れる').click();
  await expect.poll(() => app.calls('session.login')).toHaveLength(1);
  await expect(item.getByText('0点')).toBeVisible();
});

test('ログインすると、どのタブからも使える', async ({ app }) => {
  await app.start('/', shop);
  const account = await app.switchTab('アカウント');
  await account.getByText('ログイン', { exact: true }).click();
  await expect(account.getByText('山田さん')).toBeVisible();

  await app.switchTab('商品');
  await app.screen.getByText('マグカップ').click();
  const item = await app.waitForScreen('/items/2');
  await item.getByText('カートに入れる').click();
  await expect(item.getByText('1点')).toBeVisible();
});

test('休眠した画面も、戻れば描き直す', async ({ app }) => {
  await app.start('/items/2', shop);
  await app.screen.getByText('レビューを書く').click();
  const review = await app.waitForScreen('/items/2/review');
  await app.hibernate();
  await review.getByLabel('感想').fill('丈夫');
  await app.press('送る');
  await expect((await app.waitForScreen('/items/2')).getByText('2400円')).toBeVisible();
});

test('2回続けて押しても、開く画面は1つ', async ({ app }) => {
  const list = await app.start('/', { ...shop, api: { ...shop.api, 'GET /items/2': slow(100, { id: '2', name: 'マグカップ', price: 2400 }) } });
  await list.getByText('マグカップ').dblclick();
  await app.waitForScreen('/items/2');
  expect(app.urls).toEqual(['/', '/items/2']);
});

test('リンクから開き、共有の失敗でも落ちない', async ({ app }) => {
  await app.start('/', { ...shop, native: { device: { share: fails('cancelled') } } });
  const item = await app.openLink('shop://items/1');
  await expect(item.getByText('1800円')).toBeVisible();
  expect(app.title).toBe('コーヒー豆');
  await app.press('共有');
  await expect.poll(() => app.calls('device.share')).toHaveLength(1);
  await expect.poll(() => app.errors).toEqual(['cancelled']);
});

test('圏外で起動しても、電波が戻れば自動で読み直す', async ({ app }) => {
  await app.start('/', { ...shop, online: false });
  await expect.poll(() => app.failure?.code).toBe('loader_failed');
  await app.change({ online: true });
  await expect(app.screen.getByText('マグカップ')).toBeVisible();
});
