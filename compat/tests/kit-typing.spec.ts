import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { NativeShell } from './shell.ts';

const field = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true });

/** Types as a Japanese keyboard does: the text changes as a whole until it is confirmed. */
async function keyboard(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  return {
    compose: (text: string) => cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length }),
    confirm: (text: string) => cdp.send('Input.insertText', { text }),
  };
}

test.describe('typing', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'only Chromium lets a test compose text');

  let page: Page;
  test.beforeEach(async ({ shell }) => { page = await shell.open('/kit-typing'); });

  test('a field that changes its text waits until the composition is confirmed', async () => {
    const { compose, confirm } = await keyboard(page);
    const phone = field(page, '電話');
    await phone.focus();
    for (const text of ['ｋ', 'か', 'かｎ', 'かん']) {
      await compose(text);
      await expect(phone).toHaveValue(text);
    }
    await confirm('０９０');
    await expect(phone).toHaveValue('090');
    await compose('－');
    await confirm('－１');
    await expect(phone).toHaveValue('090-1');
  });

  test('app state keeps up with a composition', async () => {
    const { compose, confirm } = await keyboard(page);
    const company = field(page, '会社');
    await company.focus();
    for (const text of ['か', 'かい', 'かいｓ']) await compose(text);
    await expect(company).toHaveValue('かいｓ');
    await confirm('会社');
    await expect(company).toHaveValue('会社');
  });

  test('sending in the middle of a composition empties the field', async () => {
    const { compose, confirm } = await keyboard(page);
    const message = field(page, 'メッセージ');
    await message.focus();
    await compose('てすと');
    await page.getByRole('button', { name: '送信' }).click();
    await expect(page.locator('#messages')).toHaveText('てすと');
    await expect(message).toHaveValue('');
    await expect(message).toBeFocused();
    await compose('つぎ');
    await confirm('次');
    await expect(message).toHaveValue('次');
  });

  test('the key that confirms a composition does not leave the field', async () => {
    const { compose } = await keyboard(page);
    await field(page, '姓').focus();
    await compose('やまだ');
    await page.keyboard.press('Enter');
    await expect(field(page, '姓')).toBeFocused();
  });
});

test('the return key goes through the fields and then sends the form', async ({ shell }) => {
  const page = await shell.open('/kit-typing');
  await field(page, '姓').focus();
  await expect(field(page, '姓')).toHaveAttribute('enterkeyhint', 'next');
  for (const name of ['名', '電話', '備考']) {
    await page.keyboard.press('Enter');
    await expect(field(page, name)).toBeFocused();
  }
  await page.keyboard.press('Enter');
  await expect(field(page, '備考')).toHaveValue('\n');
  await expect(page.locator('#sent')).toHaveText('0');
  await field(page, '会社').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#sent')).toHaveText('1');
});

test('the return key of a lone field closes the keyboard', async ({ shell }) => {
  const page = await shell.open('/kit-typing');
  await field(page, 'メッセージ').focus();
  await expect(field(page, 'メッセージ')).toHaveAttribute('enterkeyhint', 'done');
  await page.keyboard.press('Enter');
  await expect(field(page, 'メッセージ')).not.toBeFocused();
});

test('a bar at the bottom does not cover the field when the keyboard opens', async ({ shell }) => {
  const page = await shell.open('/kit-typing');
  await page.evaluate(() => {
    document.getElementById('root')!.style.paddingBottom = '800px';
    document.body.insertAdjacentHTML('beforeend', '<div id="bar" style="position:fixed;inset:auto 0 0;height:80px;background:gray"></div>');
  });
  const company = field(page, '会社');
  await company.focus();
  // The keyboard takes room from the page, up to just below the field.
  const { y, height } = (await company.boundingBox())!;
  await page.setViewportSize({ width: 390, height: Math.round(y + height + 10) });
  await expect.poll(async () => {
    const [text, bar] = await Promise.all([company.boundingBox(), page.locator('#bar').boundingBox()]);
    return text!.y + text!.height <= bar!.y;
  }).toBe(true);
});

test('the page moves with a field in a bar at its bottom', async ({ shell }) => {
  const page = await shell.open('/kit-typing');
  await page.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend', '<div style="height:3000px"></div><div id="bar" style="position:sticky;bottom:0;background:gray"><input aria-label="返信"></div>');
    scrollTo(0, 500);
  });
  const keyboard = async (height: number) => {
    await page.setViewportSize({ width: 390, height: 844 - height });
    await expect.poll(async () => { const bar = (await page.locator('#bar').boundingBox())!; return Math.round(bar.y + bar.height); }).toBe(844 - height);
  };
  const top = () => page.evaluate(() => Math.round(scrollY));
  const end = () => page.evaluate(() => Math.round(document.documentElement.scrollHeight - innerHeight - scrollY));
  await field(page, '返信').focus();
  await keyboard(300);
  await expect.poll(top).toBe(800);
  // What WebKit does while the keyboard comes.
  await page.evaluate(() => scrollTo(0, 1000));
  await expect.poll(top).toBe(800);
  // Suggestions of the keyboard.
  await keyboard(344);
  await expect.poll(top).toBe(844);
  await keyboard(0);
  await expect.poll(top).toBe(500);

  // Again in the same field, on a device that takes its time.
  await field(page, '返信').click();
  await page.waitForTimeout(600);
  await page.evaluate(() => scrollTo(0, 1000));
  await keyboard(300);
  await expect.poll(top).toBe(800);
  await keyboard(0);
  await expect.poll(top).toBe(500);

  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await keyboard(300);
  await expect.poll(end).toBe(0);
  await field(page, '返信').blur();
  await keyboard(0);
  await expect.poll(end).toBe(0);
  await expect.poll(top).toBeGreaterThan(2000);
});

test('the page stays where it is for a field in a header', async ({ shell }) => {
  const page = await shell.open('/kit-typing');
  await page.evaluate(() => {
    document.getElementById('root')!.insertAdjacentHTML('beforebegin', '<div style="position:sticky;top:0"><input aria-label="絞り込み"></div>');
    document.getElementById('root')!.style.paddingBottom = '3000px';
    scrollTo(0, 500);
  });
  await field(page, '絞り込み').focus();
  await page.evaluate(() => scrollTo(0, 300));
  await page.setViewportSize({ width: 390, height: 500 });
  await expect.poll(() => page.evaluate(() => Math.round(scrollY))).toBe(500);
});

test('on iOS the shell moves the page with a field in a bar at its bottom', async ({ context, baseURL }) => {
  const shell = new NativeShell(context, baseURL!, 'ios');
  const page = await shell.open('/kit-typing');
  const told = () => shell.events.filter(({ topic }) => topic === 'screen.typing').map(({ payload }) => payload.movesPage);
  await page.evaluate(() => {
    const { focus } = HTMLElement.prototype;
    HTMLElement.prototype.focus = function (options) {
      document.title += options?.preventScroll ? ' quiet' : ' loud';
      focus.call(this, options);
    };
    document.body.insertAdjacentHTML('beforeend', '<div id="space" style="height:3000px"></div><div id="bar" style="position:sticky;bottom:0;background:gray"><label>返信<input></label></div>');
    document.title = '';
    scrollTo(0, 500);
  });
  const reply = page.locator('#bar input');
  const top = () => page.evaluate(() => Math.round(scrollY));
  const keyboard = async (height: number) => {
    await page.setViewportSize({ width: 390, height: 844 - height });
    await page.waitForTimeout(100);
  };
  await reply.click();
  await expect(reply).toBeFocused();
  await expect.poll(told).toEqual([true]);
  await page.waitForTimeout(300);
  const before = await top();
  await keyboard(300);
  expect(await top()).toBe(before);
  await keyboard(0);
  expect(await top()).toBe(before);

  await field(page, '姓').click();
  await expect.poll(told).toEqual([true, false]);
  await page.evaluate(() => scrollTo(0, 500));
  await page.locator('#bar label').click({ position: { x: 3, y: 5 } });
  await expect(reply).toBeFocused();
  await expect.poll(told).toEqual([true, false, true]);
  expect(await page.title()).toBe('quiet quiet');

  // WebKit scrolls to a field that code focuses, and the shell cannot tell how far a short page moves.
  await reply.blur();
  await page.evaluate(() => scrollTo(0, 500));
  await reply.focus();
  await page.evaluate(() => scrollTo(0, 1000));
  await keyboard(300);
  await expect.poll(top).toBe(800);
  await reply.blur();
  await keyboard(0);
  await page.evaluate(() => {
    document.getElementById('root')!.style.display = 'none';
    document.getElementById('space')!.style.height = '700px';
  });
  await reply.click();
  await expect.poll(told).toEqual([true, false, true, true, false]);
  await keyboard(300);
  await expect.poll(() => page.evaluate(() => Math.round(document.documentElement.scrollHeight - innerHeight - scrollY))).toBe(0);
  expect(await top()).toBeGreaterThan(100);
  expect(shell.errors).toEqual([]);
});

test('the shell opens the keyboard for a field that code has focused', async ({ shell }) => {
  const asked = () => shell.events.filter(({ topic }) => topic === 'screen.keyboard').length;
  const page = await shell.open('/kit-typing');
  expect(asked()).toBe(0);
  // Playwright's own focus() comes from a script too.
  await field(page, '姓').focus();
  await expect.poll(asked).toBe(1);
  // At the label, which lies over the empty field.
  await page.getByText('名', { exact: true }).click();
  await expect(field(page, '名')).toBeFocused();
  await page.waitForTimeout(100);
  expect(asked()).toBe(1);
});

test('a screen can open with the keyboard', async ({ shell }) => {
  await shell.open('/kit-typing?search');
  await expect.poll(() => shell.events.filter(({ topic }) => topic === 'screen.keyboard').length).toBe(1);
});
