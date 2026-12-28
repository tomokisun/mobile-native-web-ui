import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';

test.use({ locale: 'ja-JP' });

const errors: string[] = [];
const log = (page: Page) => page.getByText('最後の操作:');
const row = (page: Page, name: string) => page.getByRole('listitem').filter({ has: page.getByText(name, { exact: true }) });
const titles = (page: Page) => page.locator('.mnwui-row-title').allTextContents();
/** Where the content of the row is, in pixels from its place. */
const shift = (item: Locator) => item.locator('.mnwui-swipe').evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m41);

async function drag(page: Page, from: Locator, dx: number, dy = 0, release = true): Promise<void> {
  const box = (await from.boundingBox())!;
  const [x, y] = [box.x + box.width * 0.8, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 12 });
  // Held still, so the speed of the finger adds nothing.
  await page.waitForTimeout(150);
  await page.mouse.move(x + dx, y + dy);
  if (release) await page.mouse.up();
}

/** Notes in each frame after the finger is up whether a touch at the end of the row would meet an action. */
const watchEdge = (item: Locator) => item.evaluate((el) => {
  const { right, top, height } = el.getBoundingClientRect();
  const reached: boolean[] = [];
  const look = () => {
    if (!el.isConnected) return;
    reached.push(!!document.elementFromPoint(right - 1, top + height / 2)?.closest('.mnwui-actions'));
    requestAnimationFrame(look);
  };
  addEventListener('pointerup', () => requestAnimationFrame(look), { once: true });
  Object.assign(window, { reached });
});

async function expectNoGap(page: Page): Promise<void> {
  const reached = await page.evaluate(() => (window as unknown as { reached: boolean[] }).reached);
  expect(reached.length).toBeGreaterThan(5);
  expect(reached).not.toContain(false);
}

for (const platform of ['ios', 'android']) {
  test.describe(platform, () => {
    test.beforeEach(async ({ page }) => {
      errors.length = 0;
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto('/kit-rows');
      await expect(log(page)).toBeVisible();
      await page.evaluate((name) => { document.documentElement.dataset.platform = name; }, platform);
    });
    test.afterEach(() => expect(errors).toEqual([]));

    test('a swipe shows the actions, and a touch elsewhere only closes them', async ({ page }) => {
      const mail = row(page, 'メール2');
      await drag(page, mail, -100);
      const actions = await mail.locator('.mnwui-actions').evaluate((el) => (el as HTMLElement).offsetWidth);
      await expect.poll(() => shift(mail)).toBe(-actions);
      await expect(mail.getByRole('button', { name: '削除' })).toBeInViewport({ ratio: 1 });
      await expect(mail.locator('.mnwui-swipe')).toHaveAttribute('data-mnwui-pan-x');

      await row(page, 'メール4').click();
      await expect.poll(() => shift(mail)).toBe(0);
      await expect(mail.locator('.mnwui-swipe')).not.toHaveAttribute('data-mnwui-pan-x');
      await expect(log(page)).toHaveText('最後の操作: なし');
      await row(page, 'メール4').click();
      await expect(log(page)).toHaveText('最後の操作: メール4を開く');
    });

    test('the actions reach the edge while a row pulled too far goes back', async ({ page }) => {
      const mail = row(page, 'メール2');
      const own = await mail.locator('.mnwui-actions').evaluate((el) => (el as HTMLElement).offsetWidth);
      await drag(page, mail, -own - 45, 0, false);
      await watchEdge(mail);
      await page.mouse.up();
      await expect.poll(() => shift(mail)).toBe(-own);
      await expectNoGap(page);
    });

    test('the actions reach the edge while a full swipe waits, without motion too', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const mail = row(page, 'メール6');
      await drag(page, mail, -270, 0, false);
      await watchEdge(mail);
      await page.mouse.up();
      await page.waitForTimeout(300);
      await expectNoGap(page);
      await expect(mail).toHaveCount(0);
    });

    test('a tap on the open row closes it, and a short swipe does not open it', async ({ page }) => {
      const mail = row(page, 'メール2');
      await drag(page, mail, -30);
      await expect.poll(() => shift(mail)).toBe(0);
      await drag(page, mail, -100);
      await expect.poll(() => shift(mail)).toBeLessThan(-100);
      await mail.click({ position: { x: 20, y: 20 } });
      await expect.poll(() => shift(mail)).toBe(0);
      await drag(page, mail, 100);
      expect(await shift(mail)).toBe(0);
      await expect(log(page)).toHaveText('最後の操作: なし');
    });

    test('from right to left a row is swiped to the right', async ({ page }) => {
      await page.evaluate(() => { document.documentElement.dir = 'rtl'; });
      const mail = row(page, 'メール2');
      const pull = async (dx: number) => {
        const { x, y, height } = (await mail.boundingBox())!;
        await page.mouse.move(x + 60, y + height / 2);
        await page.mouse.down();
        await page.mouse.move(x + 60 + dx, y + height / 2, { steps: 12 });
        await page.mouse.up();
      };
      await pull(-50);
      expect(await shift(mail)).toBe(0);
      await pull(100);
      const actions = await mail.locator('.mnwui-actions').evaluate((el) => (el as HTMLElement).offsetWidth);
      await expect.poll(() => shift(mail)).toBe(actions);
      await expect(mail.getByRole('button', { name: '削除' })).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await mail.getByRole('button', { name: '削除' }).click();
      await expect(mail).toHaveCount(0);
    });

    test('opening a row closes the other one', async ({ page }) => {
      await drag(page, row(page, 'メール2'), -100);
      await drag(page, row(page, 'メール3'), -100);
      await expect.poll(() => shift(row(page, 'メール2'))).toBe(0);
      await expect.poll(() => shift(row(page, 'メール3'))).toBeLessThan(-100);
    });

    test('a long swipe runs the first action', async ({ page }) => {
      await drag(page, row(page, 'メール2'), -290);
      await expect(row(page, 'メール2')).toHaveCount(0);
      expect((await titles(page)).slice(0, 3)).toEqual(['メール1', 'メール3', 'メール4']);
    });

    test('the row waits for the answer of its action', async ({ page }) => {
      const mail = row(page, 'メール3');
      const ask = async (accept: boolean) => {
        page.once('dialog', (dialog) => void (accept ? dialog.accept() : dialog.dismiss()));
        await drag(page, mail, -100);
        await mail.getByRole('button', { name: '確認' }).click();
      };
      await ask(false);
      await expect.poll(() => shift(mail)).toBe(0);
      await ask(true);
      await expect(mail).toHaveCount(0);
    });

    test('the keyboard reaches the actions', async ({ page }) => {
      const mail = row(page, 'メール1');
      await mail.getByRole('button', { name: 'メール1' }).focus();
      await page.keyboard.press('Tab');
      await expect(mail.getByRole('button', { name: '削除' })).toBeFocused();
      await expect.poll(() => shift(mail)).toBeLessThan(-100);
      await page.keyboard.press('Enter');
      await expect(mail).toHaveCount(0);
    });

    test('a row is dragged by its handle', async ({ page }) => {
      await page.getByRole('radio', { name: '並べ替え' }).check();
      const handle = page.getByRole('button', { name: '並べ替え: メール2', exact: true });
      const target = (await row(page, 'メール5').boundingBox())!;
      const own = (await handle.boundingBox())!;
      await drag(page, handle, 0, target.y + target.height / 2 - own.y - own.height / 2, false);
      // The others already made room, but the page still has the old order.
      expect((await titles(page)).slice(0, 5)).toEqual(['メール1', 'メール2', 'メール3', 'メール4', 'メール5']);
      await page.mouse.up();
      await expect(log(page)).toHaveText('最後の操作: 1→4');
      expect((await titles(page)).slice(0, 5)).toEqual(['メール1', 'メール3', 'メール4', 'メール5', 'メール2']);
      await expect(page.getByRole('status')).toHaveText('30件中5番目に移動しました');
      expect(await page.locator('.mnwui-group').innerHTML()).not.toMatch(/translate|lifted/);
    });

    test('the page scrolls along when a row is held at the edge', async ({ page }) => {
      await page.getByRole('radio', { name: '並べ替え' }).check();
      const handle = page.getByRole('button', { name: '並べ替え: メール1', exact: true });
      const { x, y } = (await handle.boundingBox())!;
      await page.mouse.move(x + 20, y + 20);
      await page.mouse.down();
      await page.mouse.move(x + 20, 830, { steps: 8 });
      await expect.poll(() => page.evaluate(() => scrollY + innerHeight >= document.documentElement.scrollHeight - 1), { timeout: 10_000 }).toBe(true);
      await page.mouse.move(x + 20, 843);
      await page.mouse.up();
      await expect(log(page)).toHaveText('最後の操作: 0→29');
    });

    test('rows move without a drag too', async ({ page }) => {
      await page.getByRole('radio', { name: '並べ替え' }).check();
      const handle = page.getByRole('button', { name: '並べ替え: メール2', exact: true });
      await handle.focus();
      await page.keyboard.press('ArrowDown');
      await expect(log(page)).toHaveText('最後の操作: 1→2');
      await expect(handle).toBeFocused();
      // The browser's stand-in for the native menu asks for a number.
      page.once('dialog', (dialog) => void dialog.accept('1'));
      await handle.click();
      await expect(log(page)).toHaveText('最後の操作: 2→0');
    });

    test('axe finds nothing', async ({ page }) => {
      for (const mode of ['スワイプ', '並べ替え']) {
        await page.getByRole('radio', { name: mode }).check();
        const { violations } = await new AxeBuilder({ page: page as any }).include('#root').disableRules(['color-contrast', 'region', 'page-has-heading-one']).analyze();
        expect(violations.map(({ id, nodes }) => [id, nodes[0].html])).toEqual([]);
      }
    });
  });
}

test('a finger scrolls up and down and swipes sideways', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium takes made-up touches that scroll');
  await page.goto('/kit-rows');
  const mail = row(page, 'メール5');
  const { x, y } = (await mail.boundingBox())!;
  const client = await page.context().newCDPSession(page);
  const swipe = async (dx: number, dy: number) => {
    const at = (part: number) => [{ x: x + 250 + dx * part, y: y + 20 + dy * part }];
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
    for (let i = 1; i <= 10; i++) await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i / 10) });
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await swipe(-120, 10);
  await expect.poll(() => shift(mail)).toBeLessThan(-100);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await swipe(-20, -200);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
  await expect.poll(() => shift(mail)).toBe(0);
});
