import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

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
