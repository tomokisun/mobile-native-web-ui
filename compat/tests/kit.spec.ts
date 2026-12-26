import { AxeBuilder } from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { themeCss } from '../../packages/vite/src/theme.ts';
import { expect, test } from './fixtures.ts';

const PLATFORMS = ['ios', 'android'] as const;

test.use({ locale: 'ja-JP' });

const setPlatform = (page: Page, platform: string) => page.evaluate((name) => { document.documentElement.dataset.platform = name; }, platform);

for (const platform of PLATFORMS) {
  test.describe(platform, () => {
    let page: Page;
    test.beforeEach(async ({ shell }) => {
      page = await shell.open('/kit');
      await setPlatform(page, platform);
    });

    test('text fields say what is wrong and grow with their text', async () => {
      const mail = page.getByRole('textbox', { name: 'メール' });
      await expect(mail).toHaveAttribute('aria-invalid', 'true');
      await expect(mail).toHaveAccessibleDescription('メールアドレスの形で入力してください');
      await mail.fill('hanako@example.com');
      await expect(mail).not.toHaveAttribute('aria-invalid');
      await expect(mail).toHaveAccessibleDescription('');

      const note = page.getByRole('textbox', { name: 'メモ' });
      const before = (await note.boundingBox())!.height;
      await note.fill('1\n2\n3');
      expect((await note.boundingBox())!.height).toBeGreaterThan(before * 2.5);
    });

    test('checkbox and radio rows react as a whole', async () => {
      const all = page.getByRole('checkbox', { name: 'すべて' });
      await expect(all).toBeChecked({ indeterminate: true });
      // At the text, far from the box. The input lies over it, which Playwright takes for something in the way.
      await page.getByText('パン', { exact: true }).click({ force: true });
      await expect(page.getByRole('checkbox', { name: 'パン' })).toBeChecked();
      await expect(all).toBeChecked();
      await all.click();
      await expect(page.getByRole('checkbox', { name: '牛乳' })).not.toBeChecked();
      await expect(page.getByRole('checkbox', { name: '選べない項目' })).toBeDisabled();

      await page.getByText('S', { exact: true }).click({ force: true });
      await expect(page.getByRole('radio', { name: 'S', exact: true })).toBeChecked();
      await expect(page.getByRole('radio', { name: 'M' })).not.toBeChecked();
    });

    test('the slider follows the finger and commits at the end', async () => {
      const slider = page.getByRole('slider', { name: '音量' });
      // Rows get their real heights as they scroll into view, which moves the slider. A hover waits for it to stand still.
      await slider.hover();
      const { x, y, width, height } = (await slider.boundingBox())!;
      await page.mouse.move(x + 14 + (width - 28) * 0.4, y + height / 2);
      await page.mouse.down();
      await page.mouse.move(x + width, y + height / 2, { steps: 4 });
      await expect(slider).toHaveValue('1');
      await expect(slider).toHaveAttribute('aria-valuetext', '100%');
      await expect(page.getByText('決定した音量 40')).toBeVisible();
      await page.mouse.up();
      await expect(page.getByText('決定した音量 100')).toBeVisible();
    });

    test('the stepper counts single presses, repeats while held and stops at the end', async () => {
      const stepper = page.getByRole('group', { name: '数量' });
      const [less, more] = [stepper.getByRole('button', { name: '減らす' }), stepper.getByRole('button', { name: '増やす' })];
      const count = stepper.getByRole('status');
      await expect(less).toBeDisabled();
      await more.click();
      await expect(count).toHaveText('2');
      await more.hover();
      await page.mouse.down();
      await expect(count).toHaveText('9');
      await page.mouse.up();
      await expect(more).toBeDisabled();
      await less.click();
      await expect(count).toHaveText('8');
    });

    test('chips and cards can be pressed', async () => {
      const sale = page.getByRole('button', { name: 'セール' });
      await expect(sale).toHaveAttribute('aria-pressed', 'false');
      await sale.click();
      await expect(sale).toHaveAttribute('aria-pressed', 'true');
      await page.getByRole('button', { name: '削除: 佐藤' }).click();
      await expect(page.getByRole('group', { name: '宛先' })).toHaveText('鈴木');
      await page.getByRole('button', { name: '押せるカード 0' }).click();
      await expect(page.getByText('押せるカード 1')).toBeVisible();
      await expect(page.getByRole('progressbar', { name: 'アップロード' })).toHaveAttribute('aria-valuenow', '60');
    });

    for (const size of ['1em', '2em']) {
      test(`nothing sticks out at text size ${size}`, async () => {
        await page.evaluate((fontSize) => { document.body.style.fontSize = fontSize; }, size);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      });
    }

    for (const colorScheme of ['light', 'dark'] as const) {
      test(`axe finds nothing in ${colorScheme} mode`, async () => {
        await page.emulateMedia({ colorScheme });
        // The system colours of iOS are lighter than axe asks for, in native apps too.
        const own = await new AxeBuilder({ page: page as any }).include('#root').disableRules(['color-contrast', 'region', 'page-has-heading-one']).analyze();
        const tags = await new AxeBuilder({ page: page as any }).include('.mnwui-tag').withRules(['color-contrast']).analyze();
        expect([...own.violations, ...tags.violations].map(({ id, nodes }) => [id, nodes.map((n) => n.html)])).toEqual([]);
      });
    }
  });
}

test('each platform gets its own look', async ({ shell }) => {
  const page = await shell.open('/kit');
  const check = page.locator('.mnwui-check').first();
  await setPlatform(page, 'ios');
  await expect(check).toHaveCSS('border-radius', '50%');
  await setPlatform(page, 'android');
  await expect(check).toHaveCSS('border-radius', '2px');
});

test('a theme colours the parts of both platforms, in light and dark', async ({ shell }) => {
  const page = await shell.open('/kit');
  await page.addStyleTag({ content: themeCss({ color: '#0a7d4f', radius: 24 }) });
  // The kit has values of its own for iOS 26, and its stylesheet may come last.
  await page.addStyleTag({ content: ':root[data-ios26] { --mnwui-tint: #08f; }' });
  const button = page.getByRole('button', { name: '保存' });
  const card = page.locator('.mnwui-card').first();
  const seen: Record<string, string> = {};
  for (const platform of PLATFORMS) {
    await setPlatform(page, platform);
    await page.evaluate((on) => document.documentElement.toggleAttribute('data-ios26', on), platform === 'ios');
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      seen[`${platform} ${colorScheme}`] = await button.evaluate((el) => getComputedStyle(el).backgroundColor);
    }
    await expect(card).toHaveCSS('border-radius', '24px');
  }
  expect(seen['ios light']).toBe('rgb(10, 125, 79)');
  expect(new Set(Object.values(seen)).size).toBe(4);
});

test('with more contrast a light theme colour is darkened on iOS only', async ({ shell }) => {
  const page = await shell.open('/kit');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addStyleTag({ content: themeCss({ color: '#ffd60a' }) });
  const tint = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--mnwui-tint'));
  const seen: Record<string, string[]> = {};
  for (const platform of PLATFORMS) {
    await setPlatform(page, platform);
    const before = await tint();
    await page.evaluate(() => { document.documentElement.dataset.contrast = 'more'; });
    seen[platform] = [before, await tint()];
    await page.evaluate(() => { delete document.documentElement.dataset.contrast; });
  }
  expect(seen.ios[0]).toBe('#ffd60a');
  expect(seen.ios[1]).not.toBe(seen.ios[0]);
  expect(seen.android[1]).toBe(seen.android[0]);
});
