import { expect, test } from '../tests/fixtures.ts';

test('a data router, Tailwind CSS 3, JSX in .js files and REACT_APP_ variables', async ({ shell }) => {
  const home = await shell.open('/');
  await expect(home.getByText('home from env')).toBeVisible();
  await expect(home.locator('body')).toHaveCSS('color', 'rgb(1, 2, 3)');
  await expect(home.getByText('about')).toHaveCSS('font-weight', '700');
  await home.getByText('about').click();
  await expect.poll(() => shell.urls.at(-1)).toBe('/about');
  await expect(shell.top.getByText('about page')).toBeVisible();
});
