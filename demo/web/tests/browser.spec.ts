import type { Manifest } from '@mnwui/bridge';
import { expect, test } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';

const manifest = (): Manifest => JSON.parse(readFileSync('dist/mnwui.json', 'utf8'));
const reactRoutes = () => manifest().routes.filter((r) => !r.native && r.pattern !== '/lab/news');

test('DEV01 every screen renders in a plain browser without errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`${page.url()} ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${page.url()} ${m.text()}`); });
  for (const { pattern } of reactRoutes()) {
    await page.goto(pattern.replace(':id', '1'));
    await expect(page.locator('#root > *').first(), pattern).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test('DEV01 the build carries the SDK defaults', async ({ page }) => {
  await page.goto('/lab/text');
  const heading = page.getByRole('heading', { name: '選択できない見出し' });
  await expect(heading).toHaveCSS('user-select', 'none');
  await expect(page.getByText('選択できる本文です')).toHaveCSS('user-select', 'text');
});

test('DEV02 the browser shell pushes, goes back and returns results', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'トートバッグ 1', exact: false }).first().click();
  await expect(page).toHaveURL('/items/1');
  await expect(page).toHaveTitle('トートバッグ 1');
  await page.getByRole('button', { name: '‹' }).click();
  await expect(page).toHaveURL('/');
  await expect(page).toHaveTitle('商品');
});

test('DEV02 the back guard asks before leaving', async ({ page }) => {
  await page.goto('/items/1');
  await page.getByRole('button', { name: '評価する' }).click();
  await page.getByRole('textbox', { name: 'コメント' }).fill('draft');
  page.once('dialog', (d) => d.dismiss());
  await page.getByRole('button', { name: '‹' }).click();
  await expect(page.getByRole('textbox', { name: 'コメント' })).toHaveValue('draft');
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: '‹' }).click();
  await expect(page).toHaveURL('/items/1');
});

test('DEV03 the manifest lists every screen with its presentation', () => {
  const { routes, tabs } = manifest();
  const files = readdirSync('src/screens');
  expect(routes).toHaveLength(files.length + 1); // plus the native-only route
  const presentation = Object.fromEntries(routes.map((r) => [r.pattern, r.presentation]));
  expect(presentation).toMatchObject({
    '/': 'tab-root', '/items/:id': 'push', '/items/:id/review': 'modal', '/filter': 'sheet', '/lab/native-screen': 'push',
  });
  expect(tabs.map((t) => t.url)).toEqual(['/', '/lab', '/account']);
});
