import { expect, test, type Page } from '@playwright/test';

const SERVER = 'http://127.0.0.1:8791';
const control = async (path: string, body?: object) => {
  const response = await fetch(`${SERVER}/test/${path}`, body && { method: 'POST', body: JSON.stringify(body) });
  return response.json();
};
const say = (body: object) => control('say', body);
const setOnline = (online: boolean) => control('network', { online });

const field = (page: Page) => page.getByRole('textbox', { name: 'メッセージ' });
const bubble = (page: Page, text: string) => page.locator('p.bubble', { hasText: text });
const toEnd = (page: Page) => page.evaluate(() => document.documentElement.scrollHeight - innerHeight - scrollY);
const online = (page: Page, title: string) => expect(page).toHaveTitle(title);

/** Goes up like a finger does, a bit at a time. */
async function scrollUp(page: Page, distance: number) {
  for (let done = 0; done < distance; done += 300) {
    await page.mouse.wheel(0, -300);
    await page.waitForTimeout(20);
  }
}

async function send(page: Page, text: string) {
  await field(page).fill(text);
  await page.getByRole('button', { name: '送信', exact: true }).click();
}

test.beforeEach(async ({ page }) => {
  await control('reset', {});
  page.on('pageerror', (error) => { throw error; });
});

test('opens at the newest message and shows older ones without moving', async ({ page }) => {
  await page.goto('/rooms/team');
  await online(page, '開発チーム');
  expect(await toEnd(page)).toBeLessThan(2);

  // The message in view stays where the finger left it, however much is put above it.
  await page.mouse.move(195, 400);
  await scrollUp(page, 300);
  for (let round = 0; round < 6; round++) {
    const moved = await page.evaluate(async () => {
      const entries = document.getElementsByClassName('entry');
      const count = entries.length;
      window.scrollTo(0, innerHeight * 2);
      const seen = [...entries].find((entry) => entry.getBoundingClientRect().top > 100)!;
      const top = seen.getBoundingClientRect().top;
      while (entries.length === count) await new Promise(requestAnimationFrame);
      return Math.abs(seen.getBoundingClientRect().top - top);
    });
    expect(moved).toBeLessThan(1);
  }
  // The first scroll may load a page of its own.
  expect(await page.locator('.entry').count()).toBeGreaterThanOrEqual(350);
});

test('a new message is followed at the end and only counted further up', async ({ page }) => {
  await page.goto('/rooms/ito');
  await online(page, '伊藤');
  await say({ text: '届きました' });
  await expect(bubble(page, '届きました')).toBeInViewport();
  expect(await toEnd(page)).toBeLessThan(2);

  await page.mouse.move(195, 400);
  await scrollUp(page, 900);
  const y = await page.evaluate(() => scrollY);
  await say({ text: '続き', count: 3 });
  const pill = page.getByRole('button', { name: '最新のメッセージへ' });
  await expect(pill).toHaveText('3');
  expect(await page.evaluate(() => scrollY)).toBe(y);
  await pill.click();
  await expect(bubble(page, '続き 3')).toBeInViewport();
  await expect(pill).toBeHidden();
});

test('many messages at once are followed to the last', async ({ page }) => {
  await page.goto('/rooms/ito');
  await online(page, '伊藤');
  await say({ text: '連投', count: 40, everyMs: 20 });
  await expect(bubble(page, '連投 40')).toBeInViewport();
  expect(await toEnd(page)).toBeLessThan(2);
});

test('unread counts rise in the list and clear by reading', async ({ page }) => {
  await page.goto('/');
  const row = page.getByRole('button', { name: '伊藤', exact: false }).first();
  await online(page, 'トーク');
  await say({ text: 'いますか', count: 2 });
  await expect(page.locator('.rooms button').first()).toContainText('いますか 2');
  await expect(row.getByLabel('未読2件')).toBeVisible();
  await row.click();
  await expect(bubble(page, 'いますか 2')).toBeInViewport();
  await expect.poll(async () => (await control('state')).rooms.find((r: any) => r.id === 'ito').unread).toBe(0);
  await page.goBack();
  await expect(row).toBeVisible();
  await expect(row.getByLabel(/^未読/)).toHaveCount(0);
});

test('messages written offline wait, survive a restart and arrive once, in order', async ({ page }) => {
  await page.goto('/rooms/family');
  await online(page, '家族');
  await setOnline(false);
  await online(page, '接続中…');
  for (const text of ['一つ目', '二つ目', '三つ目']) await send(page, text);
  await expect(page.getByLabel('送信待ち')).toHaveCount(3);

  await page.reload();
  await expect(page.getByLabel('送信待ち')).toHaveCount(3);
  await say({ roomId: 'family', sender: '母', text: '先に届いた' });
  await setOnline(true);
  await online(page, '家族');
  await expect(page.getByLabel('送信待ち')).toHaveCount(0);
  await expect(page.locator('p.bubble').filter({ hasText: /先に|つ目/ })).toHaveText(['先に届いた', '一つ目', '二つ目', '三つ目']);
});

test('a message whose answer was lost is not doubled', async ({ page }) => {
  await page.goto('/rooms/family');
  await online(page, '家族');
  let lost = 0;
  await page.route('**/rooms/family/messages', async (route) => {
    if (route.request().method() !== 'POST' || lost++ > 0) return route.fallback();
    await route.fetch();
    await route.abort();
  });
  await send(page, '一度だけ');
  await send(page, '次');
  await expect.poll(async () => (await control('state')).rooms.find((r: any) => r.id === 'family').last).toMatchObject({ seq: 5, text: '次' });
  await expect(page.getByLabel('送信待ち')).toHaveCount(0);
  await expect(bubble(page, '一度だけ')).toHaveCount(1);
});

test('a picture is shown at once and sent when there is a connection', async ({ page }) => {
  await page.goto('/rooms/family');
  await online(page, '家族');
  await setOnline(false);
  page.once('dialog', (dialog) => dialog.accept('1'));
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: '写真を送る' }).click();
  await (await chooser).setFiles({ name: 'dot.png', mimeType: 'image/png', buffer: await page.screenshot() });
  const picture = page.getByRole('img', { name: '写真' });
  await expect(picture).toBeInViewport();
  await expect(page.getByLabel('送信待ち')).toHaveCount(1);
  expect(await toEnd(page)).toBeLessThan(2);
  await page.reload();
  await expect(page.getByLabel('送信待ち')).toHaveCount(1);
  await setOnline(true);
  await expect(page.getByLabel('送信待ち')).toHaveCount(0);
  await page.reload();
  await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
});

test('opens what it knows without a connection', async ({ page }) => {
  await page.goto('/rooms/ito');
  await online(page, '伊藤');
  await page.goto('/');
  await online(page, 'トーク');
  await setOnline(false);
  await page.evaluate(() => localStorage.clear());
  await page.goto('/');
  await expect(page.getByRole('button', { name: '開発チーム' })).toBeVisible();
  await page.goto('/rooms/ito');
  await expect(page.locator('.entry').last()).toBeInViewport();
  expect(await page.locator('.entry').count()).toBeGreaterThanOrEqual(50);
});

test('missed messages are filled in after a lost connection', async ({ page }) => {
  await page.goto('/rooms/ito');
  await online(page, '伊藤');
  await setOnline(false);
  await online(page, '接続中…');
  await say({ text: '不在中', count: 30 });
  await setOnline(true);
  await expect(bubble(page, '不在中 30')).toBeInViewport();
  await expect(page.locator('p.bubble', { hasText: '不在中' })).toHaveCount(30);
});

test('a message that comes between two connections is not missed', async ({ page }) => {
  await page.goto('/rooms/ito');
  await online(page, '伊藤');
  await setOnline(false);
  await online(page, '接続中…');
  // The server answers before the message, and the answer takes until the next connection is there.
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  let asked = 0;
  await page.route('**/rooms/ito/messages?after=*', async (route) => {
    if (asked++ > 0) return route.fallback();
    const response = await route.fetch();
    await held;
    await route.fulfill({ response });
  });
  await setOnline(true);
  await expect.poll(() => asked).toBe(1);
  await setOnline(false);
  await online(page, '接続中…');
  await say({ text: '切り替え中' });
  await setOnline(true);
  await online(page, '伊藤');
  release();
  await expect(bubble(page, '切り替え中')).toBeInViewport();
});

test('a short conversation stays in view above the keyboard', async ({ page }) => {
  await page.goto('/rooms/family');
  await online(page, '家族');
  const isLong = () => page.evaluate(() => document.documentElement.scrollHeight > document.documentElement.clientHeight);
  expect(await isLong()).toBe(false);
  await page.setViewportSize({ width: 390, height: 420 });
  expect(await isLong()).toBe(false);
  await expect(page.locator('.entry').first()).toBeInViewport({ ratio: 1 });
  await expect(field(page)).toBeInViewport({ ratio: 1 });
});

test('a refused message can be sent again or dropped from its mark', async ({ page }) => {
  await page.goto('/rooms/family');
  await online(page, '家族');
  await page.route('**/rooms/family/messages', (route) => (route.request().method() === 'POST' ? route.fulfill({ status: 400 }) : route.fallback()));
  await send(page, '断られる');
  const mark = page.getByRole('button', { name: '送信できませんでした' });
  await expect(mark).toBeVisible();
  page.once('dialog', (dialog) => dialog.accept('3'));
  await mark.press('Enter');
  await expect(bubble(page, '断られる')).toHaveCount(0);
});
