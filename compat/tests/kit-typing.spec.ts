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

  // In WebKit on iOS the field is emptied in another way.
  for (const platform of ['android', 'ios'] as const) {
    test(`the app changes a field in the middle of a composition (${platform})`, async ({ context, baseURL }) => {
      const page = await new NativeShell(context, baseURL!, platform).open('/kit-typing');
      const { compose, confirm } = await keyboard(page);
      const message = field(page, 'メッセージ');
      await message.focus();
      for (const [typed, sent] of [['てすと', 'てすと'], ['てすと', 'てすと|てすと']] as const) {
        await compose(typed);
        await page.getByRole('button', { name: '送信' }).click();
        await expect(page.locator('#messages')).toHaveText(sent);
        await expect(message).toHaveValue('');
        await expect(message).toBeFocused();
      }
      await compose('とう');
      await page.getByRole('button', { name: '東京都' }).click();
      await expect(message).toHaveValue('東京都');
      await compose('しぶや');
      await expect(message).toHaveValue('東京都しぶや');
      await confirm('渋谷');
      await expect(message).toHaveValue('東京都渋谷');
    });
  }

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

for (const platform of ['android', 'ios'] as const) {
  test(`a field that \`vh\` moves when the keyboard opens is in view (${platform})`, async ({ context, baseURL }) => {
    const page = await new NativeShell(context, baseURL!, platform).open('/kit-typing');
    await page.evaluate(() => {
      document.body.insertAdjacentHTML('beforeend', '<div style="height:60vh"></div><input aria-label="最後"><div style="height:100px"></div>');
      scrollTo(0, 5000);
    });
    const last = field(page, '最後');
    const inView = () => expect.poll(async () => { const { y, height } = (await last.boundingBox())!; return y >= 0 && y + height <= 844 - 336 + 1; }).toBe(true);
    await last.focus();
    await page.setViewportSize({ width: 390, height: 844 - 336 });
    await inView();
    if (platform === 'android') return;
    // WebKit moves the page once more after that.
    await page.waitForTimeout(300);
    await page.evaluate(() => scrollTo(0, 0));
    await inView();
    // Later on it is the user or the app who scrolls.
    await page.waitForTimeout(2_000);
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => scrollY)).toBe(0);
  });
}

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
  const told = () => shell.events.filter(({ topic }) => topic === 'screen.typing').at(-1)?.payload;
  await page.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend', '<div id="space" style="height:3000px"></div><div id="bar" style="position:sticky;bottom:0;background:gray"><label>返信<input></label></div>');
    scrollTo(0, 500);
  });
  const reply = page.locator('#bar input');
  const top = () => page.evaluate(() => Math.round(scrollY));
  const keyboard = async (height: number) => {
    await page.setViewportSize({ width: 390, height: 844 - height });
    await page.waitForTimeout(100);
  };
  await reply.click();
  await expect.poll(told).toEqual({ inBar: true, movesPage: true });
  await page.waitForTimeout(300);
  const before = await top();
  await keyboard(300);
  expect(await top()).toBe(before);
  await keyboard(0);
  expect(await top()).toBe(before);

  await field(page, '姓').click();
  await expect.poll(told).toEqual({ inBar: false, movesPage: false });
  await page.locator('#bar label').click({ position: { x: 3, y: 5 } });
  await expect(reply).toBeFocused();
  await expect.poll(told).toEqual({ inBar: true, movesPage: true });

  // The shell cannot tell how far a page moves that is short without the keyboard.
  await reply.blur();
  await page.evaluate(() => {
    document.getElementById('root')!.style.display = 'none';
    document.getElementById('space')!.style.height = '700px';
  });
  await reply.click();
  await expect.poll(told).toEqual({ inBar: true, movesPage: false });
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
