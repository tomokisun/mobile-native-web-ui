import { expect, test } from '@playwright/test';

const show = (id: string) => `/iframe.html?id=${encodeURIComponent(id)}&viewMode=story`;

test('状況ごとに画面を描く', async ({ page }) => {
  await page.goto(show('商品の詳細--in-cart'));
  await expect(page.locator('header')).toContainText('マグカップ');
  await expect(page.getByText('3点')).toBeVisible();
  await page.goto(show('商品の詳細--not-found'));
  await expect(page.getByRole('alert')).toHaveText('HTTP 404');
  await page.goto(show('アカウント--logged-in'));
  await expect(page.getByText('山田さん')).toBeVisible();
});

test('画面を切り替えても混ざらず、呼び出しがActionsに出る', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`/?path=/story/${encodeURIComponent('商品の詳細--in-cart')}`);
  const story = page.frameLocator('#storybook-preview-iframe');
  await expect(story.getByText('3点')).toBeVisible();
  await page.locator('#storybook-explorer-tree').getByText('Basic', { exact: true }).click();
  await expect(story.getByText('0点')).toBeVisible();
  await story.getByText('カートに入れる').click();
  await expect(story.getByText('1点')).toBeVisible();
  await page.getByRole('tab', { name: /Actions/ }).click();
  await expect(page.getByText(/ui\.toast/).first()).toBeVisible();
});
