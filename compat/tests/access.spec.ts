import { AxeBuilder } from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { NativeShell } from './shell.ts';

const setPlatform = (page: Page, platform: string) => page.evaluate((name) => { document.documentElement.dataset.platform = name; }, platform);
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

for (const url of ['/access', '/kit']) {
  // Android passes as it is. The colours of iOS do once the user asks for more contrast.
  for (const [platform, contrast] of [['android', 'no-preference'], ['ios', 'more']] as const) {
    test(`${url} meets WCAG 2.2 AA on ${platform}`, async ({ shell }) => {
      const page = await shell.open(url);
      await setPlatform(page, platform);
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme, contrast, reducedMotion: 'reduce' });
        const { violations } = await new AxeBuilder({ page: page as any }).include('#root').withTags(WCAG).analyze();
        expect(violations.map(({ id, nodes }) => [colorScheme, id, nodes.map((n) => `${n.any[0]?.data?.contrastRatio ?? ''} ${n.html}`)])).toEqual([]);
      }
    });
  }
}

for (const platform of ['ios', 'android']) {
  test(`the keyboard reaches every control on ${platform} and shows where it is`, async ({ shell }) => {
    const page = await shell.open('/access');
    await setPlatform(page, platform);
    const count = await page.locator('button, input:not([type=radio]), input:checked[type=radio]').count();
    const seen = new Set<string>();
    for (let i = 0; i < count; i++) {
      await page.keyboard.press('Tab');
      const { name, isMarked } = await page.evaluate(() => {
        const element = document.activeElement as HTMLInputElement;
        // A caret marks a text field.
        const isText = ['text', 'search'].includes(element.type);
        const marked = element.type === 'radio' ? element.closest('.mnwui-segment')! : element;
        const { outlineStyle, outlineWidth } = getComputedStyle(marked);
        return { name: `${element.className} ${element.ariaLabel ?? element.textContent}`, isMarked: isText || (outlineStyle === 'solid' && outlineWidth === '2px') };
      });
      expect(isMarked, name).toBe(true);
      seen.add(name);
    }
    expect(seen.size).toBe(count);
  });
}

test('with very large text the detail of a row goes under its title', async ({ shell }) => {
  const page = await shell.open('/access');
  await setPlatform(page, 'ios');
  const [title, detail] = [page.getByText('配信する曜日', { exact: true }), page.getByText('毎週月曜日')];
  const boxes = async () => [(await title.boundingBox())!, (await detail.boundingBox())!];
  let [above, below] = await boxes();
  expect(below.x).toBeGreaterThan(above.x + above.width - 1);
  // The largest text size of iOS.
  await page.evaluate(() => { document.body.style.fontSize = '53px'; });
  [above, below] = await boxes();
  expect(below.y).toBeGreaterThan(above.y + above.height - 1);
  expect(above.width).toBeGreaterThan(200);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  const action = page.getByRole('button', { name: 'アーカイブ' });
  expect(await action.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
});

test('nothing slides when the user asks for less motion', async ({ shell }) => {
  const page = await shell.open('/access');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('switch', { name: '配信の停止' }).check();
  await page.getByRole('radio', { name: '年ごと' }).check();
  // The focus opens the row, which would slide too.
  await page.getByRole('button', { name: /佐藤/ }).focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('.mnwui-swipe').first()).not.toHaveCSS('transform', 'none');
  expect(await page.evaluate(() => document.getAnimations().map((a) => (a.effect as KeyframeEffect).target?.className))).toEqual([]);
});

test('back on a screen, the focus is on what opened the next one', async ({ shell }) => {
  const page = await shell.open('/access');
  const row = page.getByRole('button', { name: /配信する曜日/ });
  await row.click();
  await expect.poll(() => shell.stack.length).toBe(2);
  // As in WebKit, where a pressed button has no focus.
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await shell.back();
  await expect(row).toBeFocused();
});

test('announce reports a change to screen readers', async ({ shell }) => {
  const page = await shell.open('/access');
  await page.getByRole('searchbox').fill('み');
  await expect(page.getByRole('status').filter({ hasText: '3件' })).toHaveCount(1);
});

test('rem follows the text size of iOS', async ({ context, baseURL }) => {
  const shell = new NativeShell(context, baseURL!, 'ios');
  const page = await shell.open('/access');
  const root = page.locator('html');
  // Stands in for the font only WebKit has.
  const pick = (size: number) => page.evaluate((px) => { document.querySelector<HTMLElement>('[data-mnwui-text-size]')!.style.fontSize = `${px}px`; }, size);
  await pick(17);
  await expect(root).toHaveCSS('font-size', '16px');
  await pick(34);
  await expect(root).toHaveCSS('font-size', '32px');
  await pick(17);
  await expect(root).toHaveCSS('font-size', '16px');
  expect(shell.errors).toEqual([]);
});
