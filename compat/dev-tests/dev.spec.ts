import { expect, test as base, type Page } from '@playwright/test';
import { NativeShell } from '../tests/shell.ts';

const ITEM = 'src/screens/item.tsx';

const test = base.extend<{ shell: NativeShell; edit: (file: string, from: string, to: string) => Promise<void> }>({
  shell: async ({ context, baseURL }, use) => use(new NativeShell(context, baseURL!)),
  edit: async ({ request }, use) => {
    await use(async (file, from, to) => expect(await request.post('/__test/edit', { data: { file, from, to } })).toBeOK());
    await request.post('/__test/reset', { data: {} });
    // The server has seen the files by then, so the next test does not get their updates.
    await new Promise((resolve) => setTimeout(resolve, 300));
  },
});

const errorWindow = (page: Page) => page.locator('mnwui-error-overlay .window');
/** Set before a change, gone after a reload. */
const mark = (page: Page) => page.evaluate(() => { (window as any).isSamePage = true; });
const isSamePage = (page: Page) => page.evaluate(() => (window as any).isSamePage === true);

test('a changed screen keeps its state', async ({ shell, edit }) => {
  const page = await shell.open('/items/3');
  await mark(page);
  await page.getByLabel('メモ').fill('書きかけ');
  await edit(ITEM, '>カート<', '>かご<');
  await expect(page.getByText('かご')).toBeVisible();
  await expect(page.getByLabel('メモ')).toHaveValue('書きかけ');
  expect(await isSamePage(page)).toBe(true);
});

test('a changed loader runs again', async ({ shell, edit }) => {
  const page = await shell.open('/items/3');
  await mark(page);
  await edit(ITEM, 'name: `アイテム ${params.id}`', 'name: `商品 ${params.id}`');
  await expect.poll(() => shell.calls.findLast((c) => c.method === 'screen.setOptions')?.params.title).toBe('商品 3');
  expect(await isSamePage(page)).toBe(true);
});

test('changed options reach the shell without a reload', async ({ shell, edit }) => {
  const page = await shell.open('/about');
  await mark(page);
  await edit('src/screens/about.tsx', 'このアプリについて', 'アプリ情報');
  await expect.poll(() => shell.calls.findLast((c) => c.method === 'screen.setOptions')?.params).toEqual({ title: 'アプリ情報' });
  const manifest = shell.events.findLast((e) => e.topic === 'dev.manifest')?.payload;
  expect(manifest.routes.find((r: any) => r.pattern === '/about').options.title).toBe('アプリ情報');
  expect(await isSamePage(page)).toBe(true);
});

test('an error shows its place in the source until it is fixed', async ({ shell, edit }) => {
  const page = await shell.open('/items/3');
  await mark(page);
  await page.getByLabel('メモ').fill('書きかけ');
  await edit(ITEM, 'const nav = useNavigation();', 'const nav = useNavigation(); JSON.parse("{");');
  await expect(errorWindow(page)).toContainText('SyntaxError');
  await expect(errorWindow(page)).toContainText(/item\.tsx:11:\d+/);
  await expect(errorWindow(page)).toContainText('> 11 |');
  await edit(ITEM, ' JSON.parse("{");', '');
  await expect(errorWindow(page)).toHaveCount(0);
  await expect(page.getByLabel('メモ')).toHaveValue('書きかけ');
  expect(await isSamePage(page)).toBe(true);
  expect(shell.events.filter((e) => e.topic === 'screen.failed')).toEqual([]);
});

test('an error in a handler is shown and the screen goes on', async ({ shell, edit }) => {
  const page = await shell.open('/items/3');
  await edit(ITEM, "void appState.set('cart', null)", "{ throw new Error('だめ'); }");
  await page.waitForTimeout(500);
  await page.getByText('空にする').click();
  await expect(errorWindow(page)).toContainText('Error: だめ');
  await page.mouse.click(5, 5);
  await expect(errorWindow(page)).toHaveCount(0);
  await expect(page.getByText('空にする')).toBeVisible();
});

test('a screen that fails to load is drawn once it is fixed', async ({ shell, edit }) => {
  const page = await shell.open('/broken');
  await expect(errorWindow(page)).toContainText('offline');
  await expect(errorWindow(page)).toContainText(/broken\.tsx:6:\d+/);
  await edit('src/screens/broken.tsx', "throw new Error('offline')", 'return');
  await expect(page.locator('#fixed')).toHaveText('ok');
  await expect(errorWindow(page)).toHaveCount(0);
});

test('a screen that does not compile answers the shell', async ({ shell, edit }) => {
  await edit(ITEM, 'return (', 'return ((');
  const page = await shell.open('/items/3');
  await expect(page.locator('mnwui-error-overlay .window, vite-error-overlay .window').first()).toContainText('item.tsx:31');
  await edit(ITEM, 'return ((', 'return (');
  await expect(page.getByText('カート')).toBeVisible();
});

test('an app that does not start answers the shell', async ({ shell, edit }) => {
  await edit('src/main.tsx', 'void startApp', "import './missing.ts';\nvoid startApp");
  const page = await shell.open('/items/3');
  await expect(page.locator('mnwui-error-overlay .window, vite-error-overlay .window').first()).toContainText('missing.ts');
  await edit('src/main.tsx', "import './missing.ts';\n", '');
  await expect(page.getByText('カート')).toBeVisible();
});

test('a URL without a screen says so', async ({ shell }) => {
  const page = await shell.open('/nowhere');
  await expect(errorWindow(page)).toContainText('/nowhere に合うルートの画面がありません');
});

test('the developer page shows screens, calls and errors, but no secrets', async ({ shell, context, request }) => {
  const inspector = await context.newPage();
  await inspector.goto('/__mnwui/dev');
  await request.post('/__mnwui/dev/shell', { data: {
    device: { platform: 'android', osVersion: '15', model: 'Pixel 9' },
    status: {
      screens: [
        { id: '1', url: '/', phase: 'hibernated', presentation: 'tab-root', isVisible: false },
        { id: '2', url: '/items/3', phase: 'ready', presentation: 'push', isVisible: true },
      ],
      liveWebViews: 1, spareWebViews: 1, warmSpareWebViews: 1,
    },
    metrics: [{ name: 'webview.warm', at: Date.now(), fields: { wv: 1, ms: 212 } }],
  } });
  const page = await shell.open('/broken');
  await page.evaluate(async () => {
    const { native } = await import(/* @vite-ignore */ performance.getEntriesByType('resource').map((r) => r.name).find((n) => /bridge\/src\/index\.ts/.test(n))!);
    await native.storage.set({ key: 'pin', value: 'secret-1234' });
    await native.session.getAccessToken({}).catch(() => {});
  });
  await inspector.getByRole('button', { name: 'Pixel 9 (Android 15)' }).click();
  await expect(inspector.locator('aside li')).toHaveText(['/items/3', '/休眠']);
  await expect(inspector.locator('summary', { hasText: 'webview.warm' })).toContainText('212 ms');
  await expect(inspector.locator('.error summary')).toContainText(['Error: offline']);
  const row = inspector.locator('details', { hasText: 'storage.set' });
  await row.locator('summary').click();
  await expect(row.locator('pre')).toContainText('pin');
  await expect(row.locator('pre')).not.toContainText('secret-1234');
  const token = inspector.locator('details', { hasText: 'session.getAccessToken' });
  await token.locator('summary').click();
  await expect(token.locator('pre')).toContainText('"token": "(hidden)"');
});
