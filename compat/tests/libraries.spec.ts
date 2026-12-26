import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

const openDialog = async (page: Page, button: string) => {
  await page.getByRole('button', { name: button }).click();
  await expect(page.getByText('dialog ok')).toBeVisible();
};

test('React: state, transitions, lazy, portals', async ({ shell }, { project }) => {
  const page = await shell.open('/plain/7?tab=a');
  await expect(page.getByText(`react ${project.metadata.react}.`)).toBeVisible();
  await expect(page.getByText('id 7 tab a')).toBeVisible();
  await page.getByText('count 0').click();
  await expect(page.getByText('count 1')).toBeVisible();
  await expect(page.getByText('lazy ok')).toBeVisible();
  await expect(page.getByText('portal ok')).toBeVisible();
});

test('CSS: Modules, Sass, vanilla-extract, styled-components, Emotion', async ({ shell }) => {
  const page = await shell.open('/css');
  const colors = { modules: '1, 2, 3', sass: '4, 5, 6', vanilla: '7, 8, 9', styled: '10, 11, 12', emotion: '13, 14, 15', tailwind: '16, 17, 18' };
  for (const [id, rgb] of Object.entries(colors)) await expect(page.locator(`#${id}`)).toHaveCSS('color', `rgb(${rgb})`);
});

test('Tailwind CSS: its utilities win over the SDK defaults', async ({ shell }) => {
  const page = await shell.open('/tailwind');
  const button = page.locator('#button');
  await expect(button).toHaveCSS('color', 'rgb(255, 255, 255)');
  await expect(button).toHaveCSS('font-size', '12px');
  await expect(button).toHaveCSS('font-weight', '700');
  await expect(page.locator('#link')).toHaveCSS('text-decoration-line', 'underline');
  await expect(page.locator('#select')).toHaveCSS('user-select', 'text');
  await expect(page.locator('#plain')).toHaveCSS('user-select', 'none');
});

test('MUI', async ({ shell }) => {
  const page = await shell.open('/mui');
  await page.getByRole('combobox').click();
  await page.getByRole('option', { name: 'Bbb' }).click();
  await expect(page.getByText('value b')).toBeVisible();
  await openDialog(page, 'open');
});

test('Radix UI, vaul, sonner, lucide', async ({ shell }) => {
  const page = await shell.open('/radix');
  await openDialog(page, 'open');
  await page.getByText('close').click();
  await page.getByText('menu').click();
  await page.getByText('item').click();
  await expect(page.getByText('value b')).toBeVisible();
  await page.getByRole('combobox').click();
  await page.getByRole('option', { name: 'Aaa' }).click();
  await expect(page.getByText('value a')).toBeVisible();
  await page.getByRole('button', { name: 'toast' }).click();
  await expect(page.getByText('toast ok')).toBeVisible();
  await page.getByRole('button', { name: 'drawer' }).click();
  await expect(page.getByText('drawer ok')).toBeVisible();
});

test('Chakra UI', async ({ shell }) => {
  const page = await shell.open('/chakra');
  await page.getByText('check').click();
  await expect(page.getByRole('checkbox')).toBeChecked();
  await openDialog(page, 'open');
});

test('Mantine', async ({ shell }, { project }) => {
  test.skip(project.metadata.react === '18', 'Mantine 9 itself needs React 19');
  const page = await shell.open('/mantine');
  await page.getByLabel('select').first().click();
  await page.getByRole('option', { name: 'Bbb' }).click();
  await openDialog(page, 'open');
});

test('Ant Design', async ({ shell }) => {
  await openDialog(await shell.open('/antd'), 'open it');
});

test('Headless UI', async ({ shell }) => {
  const page = await shell.open('/headless');
  await page.getByText('switch false').click();
  await expect(page.getByText('switch true')).toBeVisible();
  await openDialog(page, 'open');
});

test('SWR, TanStack Query, Apollo Client', async ({ shell }) => {
  const page = await shell.open('/data');
  for (const name of ['swr', 'query', 'apollo']) await expect(page.getByText(`${name} ok`)).toBeVisible();
});

test('React Hook Form with Zod', async ({ shell }) => {
  const page = await shell.open('/form');
  await page.getByText('save').click();
  await expect(page.getByText('too short')).toBeVisible();
  await page.getByLabel('name').fill('taro');
  await page.getByText('save').click();
  await expect(page.getByText('done taro')).toBeVisible();
});

test('Motion, Recharts, TanStack Virtual, i18next, date-fns', async ({ shell }) => {
  const page = await shell.open('/misc');
  await expect(page.getByText('i18n ok')).toBeVisible();
  await expect(page.getByText('2020-01-02')).toBeVisible();
  await expect(page.getByText('motion ok')).toBeVisible();
  await page.getByText('toggle').click();
  await expect(page.getByText('motion ok')).toHaveCount(0);
  await expect(page.locator('.recharts-line')).toBeAttached();
  await page.evaluate(() => scrollTo(0, 20_000));
  await expect(page.getByText('row 500')).toBeVisible();
});
