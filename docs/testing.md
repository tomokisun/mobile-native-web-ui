# テストの書き方

`@mnwui/testing` がネイティブの代わりをするので、画面は端末もシミュレータもなしでテストできます。

| 試したいこと | 道具 | 使うもの |
|---|---|---|
| 1つの画面の中身と、ネイティブの呼び出し | Vitest、Testing Library | `openScreen` |
| 画面をまたぐ流れ、戻る、タブ、休眠 | Playwright | `app` |
| 状況ごとの見た目 | Storybook | `screenStory` |

動く見本は [`examples/testing`](../examples/testing) にあります。下のコードはそこから抜き出したものです。

```sh
npm install -D @mnwui/testing
```

## 状況を書く

画面のまわりで起きることを、1つのオブジェクトに書きます。3つの道具で同じものを使えます。

<!-- examples/testing/test/situations.ts -->
```ts
/** A server that works. Vitest, Playwright and Storybook all start from it. */
export const shop: Situation = {
  api: {
    'GET /items': items,
    'GET /items/:id': ({ params }: { params: { id: string } }) => items.find((item) => item.id === params.id) ?? status(404),
    'POST /items/:id/reviews': ({ body }: { body: unknown }) => body,
    // Only for those who are logged in.
    'POST /cart': ({ headers }: { headers: Record<string, string> }) => (headers.authorization ? { count: 1 } : status(401)),
    'GET /me': ({ headers }: { headers: Record<string, string> }) => (headers.authorization ? { name: '山田' } : status(401)),
  },
};

export const loggedIn: Situation = { ...shop, session: { token: 'token' } };
```

| 項目 | 中身 | 省いたとき |
|---|---|---|
| `api` | サーバーの返事。キーは `GET /items/:id` の形で、`https://` から書くとそのサーバーだけに効く | 通信に手を加えない |
| `online` | `false` は圏外。すべての通信が切れ、`useOnline` にも伝わる。`change({ online: true })` で戻る | つながっている |
| `session` | `token`、401の後のトークン `refreshed`(`null` は更新の失敗)、`login`(`false` はログインの取りやめ) | ログインしていない |
| `native` | ネイティブの返事。値か関数 | 下の表 |
| `store` `storage` | `useAppState` と `useNative().storage` の初めの値 | 空 |
| `platform` | `ios` か `android` | `ios` |
| `capabilities` | 古いアプリを試すときの機能の版。`{ 'ui.datePicker': 0 }` はその機能がないアプリ | すべてある |

`api` を書くと、書いていないAPIへの通信は失敗し、足りないキーが分かります。Storybookだけは本物のサーバーへ通します。

### サーバーの返事

| 書き方 | 起きること |
|---|---|
| `{ name: '本' }` | 200でJSONを返す |
| `status(500)`、`status(422, { field: 'name' })` | その状態コードを返す |
| `offline` | 通信が切れている |
| `slow(3000, reply)` | 3秒後に返す |
| `inOrder(status(500), reply)` | 1回目は500、2回目からは `reply` |
| `({ params, query, headers, body }) => reply` | リクエストを見て決める |
| `passThrough` | 本物のサーバーへ通す |

VitestとStorybookで効くのは `fetch` だけです。axiosなどを使うアプリでは `api` を省き、[MSW](https://mswjs.io)などを使ってください。Playwrightではどれにも効きます。

### ネイティブの返事

`native: { ui: { alert: { id: 'delete' } } }` のように、`useNative()` が呼ぶ機能の返事を決めます。`fails('denied')` を書くと失敗します。決めなければ、次のように返します。

| 機能 | 返事 |
|---|---|
| `alert` | `cancel` のボタン。ボタンが1つならそれ |
| `actionSheet` `menu` `datePicker` `pickImage` | 何も選ばずに閉じる |
| `share` `authenticate` | 成功 |
| `getPermission` `requestPermission` | `granted` |
| `getPosition` | 東京駅 |
| 通知の `register` | `test-device` というトークン |

[アプリ独自のモジュール](native-modules.md)は、返事を書いたものだけが `supports()` で `true` になります。

## 1つの画面を試す

`openScreen` は、`mnwui` プラグインが集めた画面から1つを開きます。`vite.config.ts` に足す設定はありません。

<!-- examples/testing/test/item.test.tsx -->
```tsx
afterEach(closeScreen);

test('商品を描き、ヘッダーに名前を出す', async () => {
  const item = await openScreen('/items/2', shop);
  expect(item.title).toBe('マグカップ');
  expect(screen.getByText('2400円')).toBeTruthy();
});

test('カートに入れる', async () => {
  const item = await openScreen('/items/2', loggedIn);
  await userEvent.click(screen.getByText('カートに入れる'));
  expect(await screen.findByText('1点')).toBeTruthy();
  expect(item.calls('ui.toast')).toMatchObject([{ message: 'カートに入れました' }]);
});
```

開いた画面は描かずに記録します。結果を受け取る処理は `closeOpened` で試します。

<!-- examples/testing/test/item.test.tsx -->
```tsx
test('開いたレビュー画面の結果を出す', async () => {
  const item = await openScreen('/items/2', shop);
  await userEvent.click(screen.getByText('レビューを書く'));
  expect(item.opened).toEqual([{ url: '/items/2/review', presentation: 'modal' }]);
  await item.closeOpened({ stars: 5, text: '丈夫' });
  expect(screen.getByText('★5')).toBeTruthy();
});
```

loaderが失敗すると、アプリではエラー画面になります。`openScreen` はその理由で失敗します。

<!-- examples/testing/test/item.test.tsx -->
```tsx
test('商品がなければ、エラー画面になる', async () => {
  await expect(openScreen('/items/2', { api: { 'GET /items/2': status(404) } })).rejects.toMatchObject({ code: 'loader_failed', message: 'HTTP 404' });
});
```

| `openScreen` が返すもの | 役割 |
|---|---|
| `title` `options` | ヘッダーの今の内容 |
| `press('共有')` `press('その他', '削除')` | ヘッダーのボタンとメニュー |
| `calls('ui.alert')` | ネイティブを呼んだときの引数 |
| `opened` `closeOpened(result)` | 開いた画面と、その結果 |
| `closed` `replacedBy` | 自分が閉じたか、入れ替わったか |
| `back()` | 戻る。`onBack` が止めると `false` |
| `pullToRefresh()` `leaveApp()` `returnToApp()` | 引っ張って更新、アプリを離れる、戻る |
| `hibernate()` | 休眠させて描き直す。残るのは `useScreenState` と名前の付いた入力欄だけ |
| `change({...})` | 途中で状況を変える |
| `send(topic, payload)` | そのほかのイベント |

`startApp` に `wrapper` や `writes` を渡しているアプリは、`openScreen` にも同じものを渡します。

## 画面をまたいで試す

Playwrightでは、アプリと同じように1画面が1ページになります。まず `test` を用意します。

<!-- examples/testing/e2e/test.ts -->
```ts
import { mnwui, type MnwuiFixtures } from '@mnwui/testing/playwright';
import { test as base } from '@playwright/test';

export { expect } from '@playwright/test';
export const test = base.extend<MnwuiFixtures>(mnwui);
```

`playwright.config.ts` の `baseURL` は、`vite build` の結果を配るURL(`vite preview` など)にします。開発サーバーは失敗した画面に自前のエラーを出すので、エラー画面のテストには使えません。

<!-- examples/testing/e2e/shop.spec.ts -->
```ts
test('レビューを書くと、元の画面に出る', async ({ app }) => {
  await app.start('/items/2', shop);
  await app.screen.getByText('レビューを書く').click();
  const review = await app.waitForScreen('/items/2/review');
  expect(app.urls).toEqual(['/', '/items/2', '/items/2/review']);

  await review.getByLabel('感想').fill('丈夫');
  expect(await app.back()).toBe(false);
  await app.press('送る');
  await expect((await app.waitForScreen('/items/2')).getByText('丈夫')).toBeVisible();
});

test('通信が切れたらエラー画面になり、やり直せる', async ({ app }) => {
  await app.start('/', { ...shop, api: { ...shop.api, 'GET /items/2': offline } });
  await app.screen.getByText('マグカップ').click();
  await app.waitForScreen('/items/2');
  await expect.poll(() => app.failure?.code).toBe('loader_failed');

  await app.change({ api: { 'GET /items/2': { id: '2', name: 'マグカップ', price: 2400 } } });
  await app.retry();
  await expect(app.screen.getByText('2400円')).toBeVisible();
  expect(app.failure).toBeUndefined();
});
```

`title`、`options`、`press`、`calls`、`back`、`pullToRefresh`、`change`、`send` は `openScreen` と同じです。

| `app` だけにあるもの | 役割 |
|---|---|
| `start(url, 状況)` | アプリを起動する。タブでないURLなら、最初のタブの上に開く |
| `waitForScreen(url)` | その画面が一番上に来るまで待ち、ページを返す |
| `screen` `urls` | 今見えているページと、重なっている画面 |
| `switchTab('アカウント')` | タブを押す |
| `openLink('shop://items/1')` | リンクや通知から開く |
| `hibernate()` | 見えていない画面を休眠させる。戻ると描き直す |
| `failure` `retry()` | エラー画面と、その再試行ボタン |
| `external` | アプリの外で開いたURL |
| `errors` | 例外と、返事のなかった通信。テストが失敗すると表示する |

ネイティブで描く画面は、`start` の `nativeScreens: ['about']` に名前を書くと空のページになります。

## 見た目を並べる

<!-- examples/testing/stories/item.stories.ts -->
```ts
export const Basic = screenStory('/items/2', loggedIn);
export const InCart = screenStory('/items/2', { ...loggedIn, store: { cart: 3 } });
export const NotFound = screenStory('/items/2', { api: { 'GET /items/2': status(404) } });
```

Storybookは `vite.config.ts` をそのまま読みます。ネイティブの呼び出しはActionsに出ます。画面を開く操作も記録だけで、移動はしません。

## 確かめられないこと

描くのはテスト用のDOMやブラウザなので、次のことは端末かシミュレータで確かめてください。

- 遷移のアニメーション、ヘッダー、ダイアログの見た目
- WKWebViewとAndroid WebViewだけの違い
- キーボード、カメラ、生体認証の実際の動き
- 速さとメモリ
