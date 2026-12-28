import { expect, test } from '../tests/fixtures.ts';

test('client pages with params, search params and NEXT_PUBLIC_ variables', async ({ shell }) => {
  const home = await shell.open('/');
  await expect(home.getByText('home from env')).toBeVisible();
  await expect(home.getByText('unit yen')).toBeVisible();
  await home.getByText('item').click();
  await expect.poll(() => shell.urls.at(-1)).toBe('/items/8?tab=x');
  await expect(shell.top.getByText('item 8 x')).toBeVisible();
});

test('a page of the Pages Router without the part that runs on the server', async ({ shell }) => {
  const home = await shell.open('/');
  await home.getByText('settings').click();
  await expect.poll(() => shell.urls.at(-1)).toBe('/settings');
  await expect(shell.top.getByLabel('layout').getByText('settings page')).toBeVisible();
  await expect(shell.top.getByText('settings page')).toHaveCSS('font-family', 'Bentham');
});
