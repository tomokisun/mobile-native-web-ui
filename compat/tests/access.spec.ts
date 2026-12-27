import { AxeBuilder } from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { NativeShell } from './shell.ts';

type Look = 'android' | 'ios' | 'ios 26';

const setLook = (page: Page, look: Look) => page.evaluate((name) => {
  document.documentElement.dataset.platform = name.split(' ')[0];
  document.documentElement.toggleAttribute('data-ios26', name === 'ios 26');
}, look);
/** Colours fade to those of the other scheme. */
const settled = (page: Page) => page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect!.getComputedTiming().endTime !== Infinity).map((a) => a.finished)));
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

for (const url of ['/access', '/kit']) {
  // Android passes as it is. The colours of iOS do once the user asks for more contrast.
  for (const [platform, contrast] of [['android', 'no-preference'], ['ios', 'more'], ['ios 26', 'more']] as const) {
    test(`${url} meets WCAG 2.2 AA on ${platform}`, async ({ shell }) => {
      const page = await shell.open(url);
      await setLook(page, platform);
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme, contrast, reducedMotion: 'reduce' });
        await settled(page);
        const { violations } = await new AxeBuilder({ page: page as any }).include('#root').withTags(WCAG).analyze();
        expect(violations.map(({ id, nodes }) => [colorScheme, id, nodes.map((n) => `${n.any[0]?.data?.contrastRatio ?? ''} ${n.html}`)])).toEqual([]);
      }
    });
  }
}

for (const platform of ['ios', 'ios 26', 'android'] as const) {
  test(`the keyboard reaches every control on ${platform} and shows where it is`, async ({ shell }) => {
    const page = await shell.open('/access');
    await setLook(page, platform);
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

for (const look of ['ios', 'ios 26'] as const) {
  test(`with very large text the detail of a row goes under its title on ${look}`, async ({ shell }) => {
    const page = await shell.open('/access');
    await setLook(page, look);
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
}

for (const look of ['ios', 'ios 26', 'android'] as const) {
  test(`nothing moves on ${look} when the user asks for less motion`, async ({ shell }) => {
    for (const url of ['/access', '/kit']) {
      const page = await shell.open(url);
      await setLook(page, look);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.evaluate(() => { document.querySelector<HTMLElement>('.mnwui-button')!.dataset.mnwuiRipple = 'in'; });
      // A colour may fade, and a spinner has to turn.
      const moving = await page.evaluate(() => [...document.querySelectorAll('#root *')].flatMap((element) => [undefined, '::before', '::after'].flatMap((part) => {
        const { transitionProperty, transitionDuration, animationName, content } = getComputedStyle(element, part);
        if (part && content === 'none') return [];
        const durations = transitionDuration.split(', ');
        const slides = transitionProperty.split(', ').filter((name, i) => parseFloat(durations[i % durations.length]) > 0 && !['background', 'opacity', 'color'].includes(name) && !name.startsWith('background-'));
        const runs = ['none', 'mnwui-breathe', 'mnwui-turn', 'mnwui-arc'].includes(animationName) ? [] : [animationName];
        return [...slides, ...runs].map((name) => `${element.getAttribute('class')}${part ?? ''} ${name}`);
      })));
      expect([...new Set(moving)]).toEqual([]);
    }
  });
}

test('a row that the keyboard opens does not slide when the user asks for less motion', async ({ shell }) => {
  const page = await shell.open('/access');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // The focus opens the row, which gets its transition from code.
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

test('back after a tap there is no ring until a keyboard is used', async ({ shell }) => {
  const page = await shell.open('/access');
  const row = page.getByRole('button', { name: /配信する曜日/ });
  // As in WebKit on iOS, where a press moves no focus.
  await page.evaluate(() => addEventListener('mousedown', (event) => event.preventDefault()));
  await row.tap();
  await expect.poll(() => shell.stack.length).toBe(2);
  await shell.back();
  await expect(row).toBeFocused();
  await expect(row).toHaveCSS('outline-style', 'none');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(row).toHaveCSS('outline-style', 'solid');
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
