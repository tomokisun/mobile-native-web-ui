import { expect, test } from '../tests/fixtures.ts';

test('React Router 5 on React 18.2, a history used outside React, and what index.html sets up', async ({ shell }) => {
  const home = await shell.open('/');
  await expect(home.getByText('home from config', { exact: true })).toBeVisible();
  await expect(home.locator('body.page')).toHaveCSS('background-color', 'rgb(1, 2, 3)');
  await home.getByText('tab').click();
  await expect(home.getByText('home from config?tab=two')).toBeVisible();
  expect(shell.stack).toHaveLength(1);

  await home.getByText('item').click();
  await expect.poll(() => shell.urls.at(-1)).toBe('/items/3');
  await expect(shell.top.getByText('item 3')).toBeVisible();
  await shell.top.getByText('back').click();
  await expect.poll(() => shell.stack.length).toBe(1);

  await home.getByText('old').click();
  await expect.poll(() => shell.urls.at(-1)).toBe('/items/9');
  await expect(shell.top.getByText('item 9')).toBeVisible();
  await shell.top.getByText('back').click();
  await expect.poll(() => shell.stack.length).toBe(1);

  await home.getByText('window').click();
  await expect.poll(() => shell.urls.at(-1)).toBe('/items/5');
  await expect(shell.top.getByText('item 5')).toBeVisible();
});
