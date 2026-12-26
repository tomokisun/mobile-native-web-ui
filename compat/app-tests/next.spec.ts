import { expect, test } from '../tests/fixtures.ts';

test('client pages with params, search params and NEXT_PUBLIC_ variables', async ({ shell }) => {
  const home = await shell.open('/');
  await expect(home.getByText('home from env')).toBeVisible();
  await expect(home.getByText('unit yen')).toBeVisible();
  await home.getByText('item').click();
  await expect.poll(() => shell.urls.at(-1)).toBe('/items/8?tab=x');
  await expect(shell.top.getByText('item 8 x')).toBeVisible();
});
