import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

const rows = (page: Page) => page.locator('.mnwui-group > .mnwui-row-item');
const row = (page: Page, id: number) => rows(page).filter({ has: page.getByText(`項目 ${id}`, { exact: true }) });
const settled = (page: Page) => page.waitForTimeout(350);

/** The rows in the window, with their places. Fails where rows are missing, doubled or apart. */
const inWindow = (page: Page) => page.evaluate(() => {
  const seen = [...document.querySelectorAll('.mnwui-group > .mnwui-row-item')]
    .map((el) => ({ id: Number(el.querySelector('.mnwui-row-title')!.textContent!.slice(3)), box: el.getBoundingClientRect() }))
    .filter(({ box }) => box.bottom > 0 && box.top < innerHeight);
  seen.forEach(({ box }, i) => { if (i > 0 && Math.abs(box.top - seen[i - 1].box.bottom) > 0.6) throw new Error('rows are apart'); });
  if (seen[0].box.top > 0 || seen.at(-1)!.box.bottom < innerHeight) throw new Error('empty space');
  return seen.map(({ id, box }) => ({ id, top: Math.round(box.top) }));
});
/** The same rows at the same places, up to the rounding of a scroll position. */
const expectSame = (now: { id: number; top: number }[], before: { id: number; top: number }[]) => {
  expect(now.map(({ id }) => id)).toEqual(before.map(({ id }) => id));
  now.forEach(({ top }, i) => expect(Math.abs(top - before[i].top)).toBeLessThanOrEqual(1));
};
/** Scrolls and looks in the same frame, before anything late could fill a gap. */
const scrollBy = async (page: Page, y: number) => {
  await page.evaluate((by) => new Promise<void>((done) => { scrollBy(0, by); requestAnimationFrame(() => done()); }), y);
  return inWindow(page);
};

test('of thousands of rows only those near the window are in the page', async ({ shell }) => {
  const page = await shell.open('/kit-many');
  await expect(row(page, 0)).toBeVisible();
  await settled(page);
  expect(await rows(page).count()).toBeLessThan(60);
  await expect(row(page, 3)).toHaveAttribute('aria-posinset', '4');
  await expect(row(page, 3)).toHaveAttribute('aria-setsize', '5000');
  let last = 0;
  for (let i = 0; i < 12; i++) {
    const seen = await scrollBy(page, 700);
    if (i > 0) expect(seen[0].id).toBeGreaterThan(last);
    last = seen[0].id;
    expect(seen.map(({ id }) => id)).toEqual(seen.map((_, j) => last + j));
  }
  expect(await rows(page).count()).toBeLessThan(80);
});

test('rows do not jump while the page scrolls up over unknown ones', async ({ shell }) => {
  const page = await shell.open('/kit-many');
  await page.evaluate(() => scrollTo(0, 150_000));
  await settled(page);
  let before = await inWindow(page);
  for (let i = 0; i < 20; i++) {
    const after = await scrollBy(page, -150);
    const same = after.find(({ id }) => id === before[0].id)!;
    expect(Math.abs(same.top - before[0].top - 150)).toBeLessThanOrEqual(1);
    before = after;
  }
  // Giving the difference back to the scroll position moves nothing either.
  await settled(page);
  expect((await inWindow(page))[0].id).toBe(before[0].id);
  expect(Math.abs((await inWindow(page))[0].top - before[0].top)).toBeLessThanOrEqual(1);
});

test('the top is reached exactly', async ({ shell }) => {
  const page = await shell.open('/kit-many');
  await page.evaluate(() => scrollTo(0, 3000));
  await settled(page);
  for (let i = 0; i < 40; i++) await page.evaluate(() => new Promise<void>((done) => { scrollBy(0, -120); requestAnimationFrame(() => done()); }));
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await expect(page.locator('.mnwui-virtual')).toHaveCSS('height', '0px');
  await expect(page.getByText('先頭に10件足す')).toBeInViewport();
});

test('what is on the screen stays when rows are added above or grow', async ({ shell }) => {
  const page = await shell.open('/kit-many');
  await page.evaluate(() => scrollTo(0, 4000));
  await settled(page);
  const before = await inWindow(page);
  await page.getByText('先頭に10件足す').evaluate((el) => el.closest('button')!.click());
  await expect(page.getByText('5010件')).toBeAttached();
  await settled(page);
  expectSame(await inWindow(page), before);

  const { id } = before.find(({ id: i, top }) => i % 10 === 3 && top > 0)!;
  await row(page, id).getByRole('button', { name: `項目 ${id}` }).click();
  await settled(page);
  expect((await row(page, id).boundingBox())!.height).toBeGreaterThan(300);
  await inWindow(page);
});

test('the end loads more, and the last row ends the list', async ({ shell }) => {
  const page = await shell.open('/kit-many');
  for (const count of [5500, 6000]) {
    await page.evaluate(() => scrollTo(0, 1e7));
    await expect(page.getByText(`${count}件`)).toBeAttached();
  }
  for (let i = 0; i < 6; i++) { await page.evaluate(() => scrollTo(0, 1e7)); await settled(page); }
  await expect(row(page, 5999)).toBeInViewport();
  await expect(page.getByText('これで全部です')).toBeInViewport();
});

test('a row can be swiped away', async ({ shell }) => {
  const page = await shell.open('/kit-many');
  await settled(page);
  await row(page, 2).getByRole('button', { name: '削除' }).evaluate((el) => (el as HTMLElement).click());
  await expect(page.getByText('4999件')).toBeVisible();
  await expect(row(page, 2)).toHaveCount(0);
  await expect(row(page, 3)).toHaveAttribute('aria-posinset', '3');
});

test('a screen opened again shows the same rows at the same place', async ({ shell }) => {
  const page = await shell.open('/kit-many');
  await page.evaluate(() => scrollTo(0, 120_000));
  await settled(page);
  await scrollBy(page, 333);
  // Longer than the runtime waits before it reports the state.
  await page.waitForTimeout(600);
  const again = await shell.open('/kit-many', { state: shell.state });
  expectSame(await inWindow(again), await inWindow(page));
  await settled(again);
  expectSame(await inWindow(again), await inWindow(page));
});

/** What `ScreenWebView` does on Android while TalkBack reads the page. */
test('an element the shell adds for screen readers is not taken for a row', async ({ shell }) => {
  const page = await shell.open('/kit-many');
  await settled(page);
  await page.evaluate(() => {
    const group = document.querySelector('.mnwui-virtual')!.parentElement!;
    const child = document.createElement('span');
    child.dataset.mnwuiPassing = '';
    child.style.cssText = 'position:absolute;top:0;width:1px;height:1px';
    group.insertBefore(child, group.lastElementChild);
  });
  expect((await scrollBy(page, 5000))[0].id).toBeGreaterThan(30);
  await page.evaluate(() => document.querySelector('[data-mnwui-passing]')!.remove());
  await settled(page);
  expect(await rows(page).evaluateAll((all) => all.map((el) => Number(el.getAttribute('aria-posinset')))))
    .toEqual(await rows(page).evaluateAll((all) => all.map((el) => Number(el.querySelector('.mnwui-row-title')!.textContent!.slice(3)) + 1)));
});
