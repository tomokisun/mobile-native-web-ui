import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

/** Pixels that differ clearly between two screenshots. */
const difference = (page: Page, images: string[]): Promise<number> => page.evaluate(async (sources) => {
  const [a, b] = await Promise.all(sources.map(async (source) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${source}`)).blob());
    const canvas = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
    canvas.drawImage(image, 0, 0);
    return canvas.getImageData(0, 0, image.width, image.height).data;
  }));
  let count = 0;
  for (let i = 0; i < a.length; i += 4) if ([0, 1, 2].some((c) => Math.abs(a[i + c] - b[i + c]) > 48)) count++;
  return count;
}, images);

for (const platform of ['ios', 'android']) {
  test(`the parts are mirrored from right to left on ${platform}`, async ({ shell }) => {
    const page = await shell.open('/direction');
    await page.evaluate((name) => { document.documentElement.dataset.platform = name; }, platform);
    // Letters and checkmarks are not mirrored, so they stay out of the picture.
    await page.addStyleTag({ content: '*, ::before, ::after { color: transparent !important; transition: none !important; } ::placeholder { color: transparent !important; } .mnwui-check::after, .mnwui-radio::after, .mnwui-chip-body::before { border-color: transparent !important; }' });
    const shoot = async (dir: string, transform: string) => {
      await page.evaluate((style) => {
        document.documentElement.dir = style.dir;
        document.getElementById('root')!.style.transform = style.transform;
      }, { dir, transform });
      return (await page.screenshot({ fullPage: true })).toString('base64');
    };
    const ltr = await shoot('ltr', '');
    const rtl = await shoot('rtl', 'scaleX(-1)');
    // Without the turn the two do differ, so the comparison sees the parts.
    expect(await difference(page, [ltr, await shoot('ltr', 'scaleX(-1)')])).toBeGreaterThan(300);
    expect(await difference(page, [ltr, rtl])).toBeLessThan(20);
  });
}
