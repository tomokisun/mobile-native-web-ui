import { expect, test } from '../tests/fixtures.ts';

test('React Router 6 on React 18, Tailwind CSS, an alias and .env', async ({ shell }) => {
  const home = await shell.open('/');
  await expect(home.getByText('shop from env')).toBeVisible();
  await home.getByText('item').click();
  await expect.poll(() => shell.urls.at(-1)).toBe('/items/3');
  const item = shell.top;
  await expect(item.getByText('loaded 3')).toBeVisible();
  const add = item.getByRole('button', { name: 'add' });
  await expect(add).toHaveCSS('color', 'rgb(255, 255, 255)');
  await add.click();
  await expect(add).toHaveText('add 1');
  await item.getByText('back').click();
  await expect.poll(() => shell.stack.length).toBe(1);
  // What the other screen added.
  await expect(home.getByText('cart 1')).toBeVisible();
});
