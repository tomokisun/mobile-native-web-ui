import { expect, test as base, type FrameLocator, type Page } from '@playwright/test';

const test = base.extend<{ errors: string[] }>({
  errors: [async ({ page }, use) => {
    const errors: string[] = [];
    // The fonts come from outside and may be missing here.
    await page.route(/fonts\.googleapis/, (route) => route.fulfill({ contentType: 'text/css', body: '' }));
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    await use(errors);
    expect(errors).toEqual([]);
  }, { auto: true }],
});

/** The phone of a sample, by the route it starts with. */
function phone(page: Page, start: string) {
  const root = page.locator(`article:not([hidden]) .demo[data-start="${start}"]`);
  const top = root.locator('.screen[data-state="top"]:not([hidden]):not([inert])');
  return { root, top, bar: top.locator('.bar'), content: top.frameLocator('iframe') as FrameLocator };
}

test('every sample starts on both platforms', async ({ page }) => {
  await page.goto('/');
  const demos = await page.locator('.demo').evaluateAll((all) => all.map((demo) => ({ page: demo.closest('article')!.id, start: (demo as HTMLElement).dataset.start! })));
  expect(demos.length).toBeGreaterThan(8);
  for (const platform of ['Android', 'iOS']) {
    for (const demo of demos) {
      await page.goto(`/#${demo.page}`);
      const { root, content } = phone(page, demo.start);
      await root.scrollIntoViewIfNeeded();
      await root.getByRole('button', { name: platform }).click();
      await expect(content.locator('#root > *').first()).toBeVisible();
      await expect(content.locator('html')).toHaveAttribute('data-platform', platform.toLowerCase());
    }
  }
});

test('links inside the site lead to a heading', async ({ page }) => {
  await page.goto('/');
  expect(await page.locator('a[href^="#"]').evaluateAll((links) => links.map((a) => a.getAttribute('href')!).filter((href) => !document.getElementById(href.slice(1))))).toEqual([]);
  const ids = await page.locator('[id]').evaluateAll((all) => all.map(({ id }) => id));
  expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
});

test('a memo is added, opened and removed', async ({ page }) => {
  await page.goto('/#tutorial');
  const { root, bar, content } = phone(page, '/');
  await bar.getByRole('button', { name: '追加' }).click();
  await expect(bar.getByRole('button', { name: '保存' })).toBeDisabled();
  await content.getByLabel('タイトル').fill('洗濯');
  await content.getByLabel('本文').fill('白いシャツ');
  await bar.getByRole('button', { name: '保存' }).click();
  await expect(root.getByRole('status')).toHaveText('「洗濯」を追加しました');
  await content.getByText('洗濯').click();
  await expect(content.getByText('白いシャツ')).toBeVisible();
  await bar.getByRole('button', { name: '削除' }).click();
  await root.getByRole('alertdialog').getByRole('button', { name: '削除' }).click();
  await expect(content.getByText('買い物')).toBeVisible();
  await expect(content.getByText('洗濯')).toHaveCount(0);
});

test('leaving a half-written memo asks first', async ({ page }) => {
  await page.goto('/#tutorial');
  const { root, bar, content } = phone(page, '/');
  await bar.getByRole('button', { name: '追加' }).click();
  await content.getByLabel('タイトル').fill('洗濯');
  await expect(bar.getByRole('button', { name: '保存' })).toBeEnabled();
  await root.locator('.scrim').click({ position: { x: 100, y: 10 } });
  await root.getByRole('button', { name: '編集を続ける' }).click();
  await expect(content.getByLabel('タイトル')).toHaveValue('洗濯');
  await bar.getByRole('button', { name: '閉じる' }).click();
  await root.getByRole('button', { name: '破棄' }).click();
  await expect(content.getByText('買い物')).toBeVisible();
});

test('a sheet returns its result', async ({ page }) => {
  await page.goto('/#navigation');
  const { content } = phone(page, '/navigation');
  await content.getByText('色を選ぶ').click();
  await content.getByText('緑').click();
  await expect(content.getByRole('button', { name: '色を選ぶ' }).locator('.dot')).toHaveCSS('background-color', 'rgb(52, 199, 89)');
});

test('screens stack up and close together', async ({ page }) => {
  await page.goto('/#navigation');
  const { root, bar, content } = phone(page, '/navigation');
  await content.getByText('次の画面へ進む').click();
  await expect(bar.locator('strong')).toHaveText('1枚目');
  await content.getByText('次へ').click();
  await expect(bar.locator('strong')).toHaveText('2枚目');
  await content.getByText('この画面を差し替える').click();
  await expect(bar.locator('strong')).toHaveText('3枚目');
  await bar.getByRole('button', { name: '戻る' }).click();
  await expect(bar.locator('strong')).toHaveText('1枚目');
  await content.getByText('次へ').click();
  await expect(bar.locator('strong')).toHaveText('2枚目');
  await content.getByText('最初の画面まで戻る').click();
  await expect(bar.locator('strong')).toHaveText('画面遷移');
  await expect(root.locator('.screen[data-state="exit"]')).toHaveCount(0);
});

test('a like reaches the list behind', async ({ page }) => {
  await page.goto('/#data');
  const { bar, content } = phone(page, '/news');
  await content.getByText('商店街で朝市').click();
  await content.getByRole('button', { name: 'いいね 0' }).click();
  await expect(content.getByRole('button', { name: 'いいね 1' })).toBeVisible();
  await bar.getByRole('button', { name: '戻る' }).click();
  await expect(content.getByRole('button', { name: '商店街で朝市 1' })).toBeVisible();
});

test('tabs share the cart', async ({ page }) => {
  await page.goto('/#state');
  const { root, content } = phone(page, '/shop');
  await content.getByText('マグカップ').click();
  await root.getByRole('button', { name: 'カート' }).click();
  await expect(content.getByText('マグカップ')).toBeVisible();
  await content.getByText('空にする').click();
  await root.getByRole('button', { name: 'お店' }).click();
  await expect(root.locator('.screen[data-state="top"]:not([hidden]) .bar strong')).toHaveText('お店');
});

test('logging in and out changes the screen', async ({ page }) => {
  await page.goto('/#login');
  const { root, content } = phone(page, '/account');
  await content.getByText('ログイン', { exact: true }).click();
  await root.getByRole('alertdialog').getByRole('button', { name: 'ログイン' }).click();
  await expect(content.getByText('ログイン中です')).toBeVisible();
  await content.getByText('ログアウト').click();
  await expect(content.getByText('ログインすると注文を見られます')).toBeVisible();
});

test('only saved state survives hibernation', async ({ page }) => {
  await page.goto('/#state');
  const { root, content } = phone(page, '/state');
  await content.getByText('両方を1増やす').click();
  await content.getByLabel('ひとこと').fill('途中');
  await root.getByRole('button', { name: '休眠させて戻す' }).click();
  await expect(root.getByRole('status')).toBeVisible();
  await expect(content.getByText('useState', { exact: true }).locator('xpath=ancestor::*[@role="listitem"]')).toContainText('0');
  await expect(content.getByText('useScreenState').locator('xpath=ancestor::*[@role="listitem"]')).toContainText('1');
  await expect(content.getByLabel('ひとこと')).toHaveValue('途中');
});

test('native features answer', async ({ page }) => {
  await page.goto('/#native');
  const { root, content } = phone(page, '/native');
  await content.getByText('アラート').click();
  await root.getByRole('button', { name: '保存', exact: true }).click();
  await expect(content.getByText('結果: save')).toBeVisible();
  await content.getByText('日付を選ぶ').click();
  await root.getByLabel('日付').last().fill('2027-01-02');
  await root.getByRole('button', { name: '完了' }).click();
  await expect(content.getByText('結果: 2027/1/2')).toBeVisible();
  await content.getByText('現在地').click();
  await root.getByRole('button', { name: '許可しない' }).click();
  await expect(content.getByText('結果: 許可されていません')).toBeVisible();
});

test('search finds a function in a table and goes there', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('/');
  await page.keyboard.type('haptics');
  await expect(page.getByRole('option').first()).toContainText('haptics.impact');
  await page.keyboard.press('Enter');
  await expect(page.locator('#public-api tr[data-found]')).toBeInViewport();
  await page.getByRole('combobox').fill('ログイン トークン');
  await expect(page.getByRole('option').first()).toContainText('ログイン');
  await page.getByRole('combobox').fill('ぬるぽ');
  await expect(page.locator('#results').getByText('見つかりません')).toBeVisible();
});

for (const width of [360, 700]) {
  test(`nothing is wider than a ${width}px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    for (const id of await page.locator('article').evaluateAll((all) => all.map((article) => article.id))) {
      await page.goto(`/#${id}`);
      await expect(page.locator(`#${id}`)).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth), id).toBeLessThanOrEqual(width);
    }
  });
}
