import { expect, test } from '../tests/fixtures.ts';

test('the starter opens an item', async ({ shell }) => {
  const home = await shell.open('/');
  await home.getByText('マグカップ').click();
  await expect.poll(() => shell.urls.at(-1)).toBe('/items/2');
  await expect(shell.top.getByText('2400円')).toBeVisible();
});
