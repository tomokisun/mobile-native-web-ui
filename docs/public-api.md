# 公開API

SDKを使うアプリが触れる面を1枚にまとめたものです。アプリへの入れ方は[導入ガイド](getting-started.md)にあります。型の正は `packages/bridge/src/contract.ts` で、Swift・Kotlin・Web側の型はそこから `npm run generate` で作ります。

公開しているものの全部は、型ごと `api/` にあります。公開APIを変えたら `npm run api` で書き直し、差分をPRに入れてください。書き直していない変更はCIで止まります。

## 配置

| 場所 | 中身 |
|---|---|
| `packages/bridge` | `@mnwui/bridge`。ブリッジの定義(`contract.ts`)、通信路、ブラウザ用シェル。アプリは直接使わない |
| `packages/react` | `@mnwui/react`。画面の定義、フック、UIキット、ランタイム |
| `packages/vite` | `@mnwui/vite`。画面を集めて `mnwui.json`(ルートマニフェスト)を作るViteプラグイン |
| `packages/adapters` | `@mnwui/adapters`。React Router、TanStack Router、wouter、Next.jsのコードを画面で動かす部品と、ストアの共有 |
| `packages/extras` | `@mnwui/extras`。クリップボード、ファイル、画面の点灯維持、コードの読み取り、連絡先、カレンダー |
| `packages/testing` | `@mnwui/testing`。Vitest、Playwright、Storybookでネイティブの代わりをするテスト用シェル |
| `packages/cli` | `@mnwui/cli`。新しいアプリの作成、既存のReactアプリへの追加、動かない書き方の検査 |
| `packages/release` | `mnwui-release`。Webバンドルの署名、段階配信、ロールバックをするCLI |
| `packages/codegen` | `@mnwui/codegen`。`contract.ts` とアプリ独自の契約からSwift・Kotlinを生成 |
| `ios` | Swift Package `MNWUI`(iOS 17以降) |
| `android` | Gradleプロジェクト。`:mnwui`(minSdk 29)と、Android SDKなしでテストできる `:contract` |
| `demo` | 全機能を使うデモアプリ |
| `compat` | 主なライブラリと既存アプリの形を、画面と同じ条件で動かすテスト |
| `examples/testing` | テストの見本。1つのアプリをVitest、Playwright、Storybookで試す |
| `examples/starter` | リポジトリの外から組み込む最小のアプリ。導入ガイドのコードの元 |

npmはリポジトリ直下のworkspacesです。`npm install` は直下で1回だけ実行し、`demo/*` にロックファイルを置きません。

## Webアプリ

```ts
// vite.config.ts
import react from '@vitejs/plugin-react';
import { mnwui } from '@mnwui/vite';

export default {
  plugins: [react(), mnwui({
    bundleVersion: '1.0.0',
    minShellVersion: '0.1.0',
    tabs: [{ id: 'home', title: 'ホーム', url: '/', systemIcon: 'house' }],
    routes: [{ pattern: '/help/*', presentation: 'external' }], // Reactの画面を持たないルート
  })],
};
```

```tsx
// src/main.tsx
import { startApp } from '@mnwui/react';
import { bundleVersion, screens } from 'virtual:mnwui/screens';

void startApp({ screens, bundleVersion });
```

`src/screens/` 以下で `defineScreen(...)` をdefault exportしたファイルが1画面になります。別のフォルダに置くときは `mnwui({ screensDir: 'app/screens' })` と書きます。`route`、`presentation`、`options`、`preload`、`native` はビルド時に読むので、リテラルか同じファイルの定数で書きます。

```tsx
// 引数は url, params, query。画面が復元されるときは、useScreenState の値が restored に入る
const loader = ({ params }) => query(['item', params.id], () => api.getItem(params.id));

export default defineScreen({
  route: '/items/:id',
  presentation: 'push',          // push | modal | sheet | tab-root | external
  options: { title: '商品詳細' },
  preload: true,                 // 予備のWebViewでチャンクを先に評価し、リンクに指が触れた時点でloaderと描画を始める。開かれないこともあるので、描いただけで何かを変える画面には付けない
  native: 'itemDetail',          // この名前のネイティブ画面があるシェルでは、そちらで開く
  loader,
  component: ItemDetail,
  skeleton: ItemSkeleton,        // loaderが遅いときに表示。省くとネイティブのスピナー
});
```

React 18.3以降と19で動きます。SDKの既定のCSS(文字を選択できなくする、リンクの色を消すなど)はカスケードレイヤー `mnwui` に入れてあり、アプリのCSSが必ず勝ちます。Tailwind CSSのようにレイヤーを使うものも同じです。

TypeScriptの設定では、`types` に `@mnwui/vite/client` を足します。このリポジトリの中のアプリは、SDKをTypeScriptのまま読むので `allowImportingTsExtensions` と `noEmit` も要ります。

### フック

| API | 役割 |
|---|---|
| `useNavigation()` | `push` `present` `replace` `pop` `popToRoot` `dismiss` `setResult` `switchTab` `setTabBadge` |
| `useRoute()` | `params` `query` `url` `pattern` |
| `useLoaderData<typeof loader>()` | loaderの結果。`query()` を返したものは更新に追従する |
| `useScreenOptions({...})` | タイトル、左右のボタン(`onPress`、`menu`)、`onBack`(戻るガード)、`onRefresh`(引っ張って更新) |
| `useScreenLifecycle({...})` | `onAppear` `onDisappear` `onFocus` `onBlur` `onAppState` `onMemoryWarning` `onDeepLink` `onNotification` `onNotificationOpen` |
| `useScreenState(key, initial)` | 休眠やプロセス終了をまたいで残る状態 |
| `useScreenResult(fn)` | 開いた画面の結果。自分が休眠した場合も届く |
| `useOnline()` | 接続があるか。`false` なら確実に圏外 |
| `useWaitingWrites(write)` | サーバーにまだ届いていない書き込み。`params` `createdAt` `error` `retry()` `discard()`。省くとすべて |
| `useAppState(key, initial)` | 全画面で共有する状態。正はネイティブが持つ。`useScreenState` と同じく、前の値から次を決める関数も渡せる |
| `useNativeEvent(topic, fn)` | アプリ独自のモジュールが送るイベント |
| `useLocale()` | アプリの言語と向き、`setLocale`。[多言語と右から左の表示](guides/languages.md)を参照 |
| `useNative()` | `alert` `actionSheet` `menu` `datePicker` `toast` `haptics` `share` `pickImage` `getPosition` `authenticate` `getPermission` `requestPermission` `notifications` `storage` `login` `logout` `openExternal` `openSettings` |

`nav.push()` と `nav.present()` は、開いた画面が閉じたときに、その結果で解決します。

`alert()` `confirm()` `prompt()` と `<input type="file">` はネイティブのダイアログと選択画面で動きます。ルートに当たる普通の `<a href="/...">` はネイティブの画面として開き、ほかの URL はアプリの外で開きます。

### 画面の設定

`defineScreen` の `options` と `useScreenOptions` で使える項目です。後者が前者を上書きします。

| 項目 | 役割 |
|---|---|
| `title` | ナビバーのタイトル |
| `largeTitle` | 大きいタイトル |
| `headerShown` `tabBarHidden` | ナビバーを出すか、タブバーを隠すか |
| `backTitle` | この画面の上に開いた画面の「戻る」の文字(iOS) |
| `leftButtons` `rightButtons` | ナビバーのボタン。`id` は必須。ほかに `title` `systemIcon` `androidIcon` `accessibilityLabel` `style`(`plain` `prominent` `destructive`) `disabled` `menu` |
| `pullToRefresh` | 引っ張って更新。`onRefresh` がなければ、loaderのクエリを取り直す |
| `bounces` | 端での跳ね返り |
| `backgroundColor` `backgroundColorDark` | WebViewの後ろの色。`#rrggbb`。iOSでは省くと、ページを描いたときの `body` の背景色 |
| `sheetDetents` `sheetGrabber` | シートの高さ(`medium` `large`)とつまみ |

iOS 26では、画面のどこを右へスワイプしても前の画面に戻ります。`<input type="range">` と、右へ戻せる横スクロールの上では戻りません。自作のスライダーや地図のように指で横に動かす部品には `data-mnwui-pan-x` 属性を付けてください。左端からのスワイプはいつでも効きます。

画面の下端に固定する欄は `position: sticky; bottom: var(--mnwui-bottom-inset)` と書きます。`bottom: 0` では、スクロールの途中でホームインジケータやジェスチャーバーに重なります。キーボードが開いている間は、キーボードの真上に来ます。その欄に文字を入力するときは、上に見えている内容も一緒に動きます。

`systemIcon` はSF Symbolsの名前です。タブでは、`selectedSystemIcon` がなければ塗りつぶしの記号(`.fill`)があるときそれを使います。Androidでは主なものを同梱のアイコンに置き換え、`androidIcon` を書くとアプリのdrawableを使います。

### ネイティブの機能

`useNative()` が返す関数です。キャンセルされたときは `undefined` か `false` を返します。

| 関数 | 結果 |
|---|---|
| `alert({ title, message, buttons })` | 押したボタンの `id`。`buttons` を省くとOKだけ |
| `actionSheet({ title, message, items, anchor })` | 選んだ項目の `id` |
| `menu({ items, anchor })` | 選んだ項目の `id`。`anchor` は元になる要素 |
| `datePicker({ mode, value, min, max })` | `Date`。`mode` は `date` `time` `datetime` |
| `toast(message, duration)` | なし。`duration` は `short` `long` |
| `haptics.impact(style)` `haptics.selection()` `haptics.notification(type)` | なし |
| `share({ title, text, url })` | 共有したかどうか |
| `pickImage({ source, multiple, maxSize })` | `{ url, width, height }` の配列。`source` は `camera` `library`。`url` はアプリを再起動するまで有効 |
| `getPosition()` | `{ latitude, longitude, accuracy, timestamp }` |
| `authenticate(reason)` | 生体認証か端末のパスコードで本人と確かめられたか |
| `getPermission(name)` `requestPermission(name)` | `granted` `denied` `undetermined`。`name` は `camera` `location` `notifications` |
| `notifications.register()` | `{ service, token }`。サーバーが通知を送る宛先。`service` は `apns` `fcm` |
| `notifications.setBadge(count)` | アプリアイコンの数字。0で消える。Androidでは何も起きない |
| `notifications.clear()` | 通知センターに残っているこのアプリの通知を消す |
| `storage.get(key)` `storage.set(key, value)` `storage.remove(key)` | KeychainとKeystoreで暗号化した保存 |
| `login()` `logout()` | `login` はログインしたかどうか |
| `openExternal(url)` `openSettings()` | アプリ内ブラウザか、OSの設定画面を開く |

メニューやダイアログの答えを待った後は、ブラウザから見るとタップの続きではなくなります。iOSでは `navigator.clipboard.writeText()` のような、タップの中でしか使えないWebのAPIが失敗します。

失敗したときは `BridgeError` を投げます。両OSで同じ `code` なので、理由を見分けられます。

| `code` | 理由 |
|---|---|
| `permission_denied` | カメラか位置情報を利用者が断っている。`openSettings()` で設定画面へ案内する |
| `unavailable` | この端末かアプリの設定では使えない。カメラがない、画面ロックがない、`push` を設定していないなど |
| `location_failed` `storage_failed` | 位置を測れなかった、保存できなかった |
| `no_session` | `ShellConfiguration` に `session` がない |
| `not_visible` | いちばん手前の画面でしか呼べない |
| `bad_params` | 引数の誤り。ないタブを指定したときも |
| `not_found` | このシェルにない機能を呼んだ。先に `supports('ui.datePicker', 2)` で確かめられる |
| `timeout` | OSから返事がなかった |
| `no_shell` | シェルのないところで呼んだ |
| `native_error` | そのほか。ネイティブ側のアプリのコードが投げたエラーもここに入る |

ここにない機能は、アプリのSwiftとKotlinで書いて `native.<モジュール>.<メソッド>()` で呼べます。手順は[アプリ独自のネイティブ機能](native-modules.md)にあります。

### プッシュ通知

組み込み方は[導入ガイド](getting-started.md#プッシュ通知)にあります。

| `useScreenLifecycle` | 呼ばれるとき |
|---|---|
| `onNotification(notification)` | アプリを開いている間に通知が届いた。表示中の画面で呼ばれる |
| `onNotificationOpen(notification)` | 通知がタップされた。`url` の画面を開いたあと、その画面で呼ばれる |

`notification` は `{ id, title, body, url, data }` です。`url` は、サーバーが通知のデータに入れた `url` で、タップしたときに開く画面になります。`/items/1` のほか、`https://example.com/items/1` のような形でも `/items/1` を開きます。`url` がなければ、アプリが前に出るだけです。

- バックグラウンドのAndroidでFirebaseが表示した通知は、タップ時に `title` と `body` を持ちません。画面で使う値は `data` に入れてください。
- FCMの `data` の値は文字列だけです。APNsでは数値やオブジェクトも届きます。
- タイトルも本文もない通知は、Androidでアプリを開いている間だけ `onNotification` に届きます。それ以外の裏での処理はアプリ側で実装します。

### 追加の機能

使うアプリだけが入れる機能です。本体に含めないので、使わないアプリに権限の説明や容量は増えません。

| import | 関数 | 結果 |
|---|---|---|
| `@mnwui/extras/device` | `clipboard.read()` `clipboard.write(text)` | 文字列。文字がなければ `undefined` |
| | `pickFiles({ types, multiple })` | `{ url, name, type, size }` の配列。`url` はアプリを再起動するまで有効 |
| | `saveFile(name, content)` `shareFile(name, content)` | 保存または共有したか。`content` は文字列、`Blob`、`{ url }`。Androidの共有は、実際に共有したかが分からず常に `true` |
| | `useKeepAwake(enabled)` | この画面が見えているあいだ、画面を消灯させない |
| `@mnwui/extras/scanner` | `scanCode(formats)` | `{ text, format }`。QRコードと主なバーコードを読む |
| `@mnwui/extras/organizer` | `pickContact(field)` | `{ name, value }`。`field` は `phone` `email`。連絡先の権限は要らない |
| | `addCalendarEvent({ title, start, end, allDay, location, notes })` | 保存したか。Androidは分からないので `undefined`。カレンダーの権限は要らない |

`npm install @mnwui/extras` のあと、使うものをネイティブ側にも足します。

| | iOSのproduct | Androidの依存 | シェルに渡す関数 |
|---|---|---|---|
| device | `MNWUIDevice` | `io.github.tomokisun:mnwui-device` | `deviceExtensions(shell)` |
| scanner | `MNWUIScanner` | `io.github.tomokisun:mnwui-scanner` | `scannerExtensions(shell)` |
| organizer | `MNWUIOrganizer` | `io.github.tomokisun:mnwui-organizer` | `organizerExtensions(shell)` |

```swift
configuration.extensions = { deviceExtensions($0) + scannerExtensions($0) }
```

```kotlin
ShellConfiguration(extensions = { deviceExtensions(it) + scannerExtensions(it) })
```

scannerは、iOSでは `NSCameraUsageDescription` が要ります。AndroidではGoogle Play開発者サービスの画面を使うので権限は要らず、サービスのない端末では `unavailable` になります。ブラウザで画面を開くときの代わりは `startApp({ screens, bundleVersion, browser: () => import('@mnwui/extras/browser') })` で入ります。

### データ

| API | 役割 |
|---|---|
| `query(key, fetch, { staleTime, offline })` | loaderが返すサーバーのデータ。全画面で共有する。`offline: true` で端末にも残す |
| `defineWrite({ name, send, onSent })` | 通信が戻るまで端末で預かる書き込み。`startApp({ writes })` に渡し、画面から `send(params)` で呼ぶ |
| `WriteRefused` | `send` の中で投げると、送り直さずに利用者の判断を待つ |
| `invalidateQueries(keyPrefix)` | 前方一致するクエリを全画面で古いものとし、取り直す |
| `useQuery` `useInfiniteQuery` `useMutation` | TanStack Queryと同じ。loaderの外で使う |
| `queryClient` | この画面のTanStack Queryのクライアント |
| `authFetch(input, init)` | アクセストークンを付けた `fetch`。401なら1回だけ取り直す |
| `getAccessToken({ forceRefresh })` | アクセストークン。ログアウト中は `undefined` |
| `appState.get` `appState.set` `appState.subscribe` | Reactの外から使う `useAppState`。`null` を入れると消える |
| `format.date` `format.number` `format.relativeTime` | アプリの言語と端末の地域に合わせた日付、数、「5分前」 |
| `mark(name, data)` | 計測イベントを送る |
| `announce(message)` | 画面の一部が変わったことを、フォーカスを動かさずに読み上げる |
| `shell()` `isNative()` `supports(name, version)` | シェルの版やOSの情報、ネイティブの中で動いているか、シェルに機能があるか |

使い方は[圏外でも使えるようにする](guides/offline.md)にあります。

### 部品

| 部品 | 主なprops |
|---|---|
| `Link` | `to` `presentation` |
| `List` | `plain`(画面の端まで伸ばす) |
| `List.Section` | `header` `footer` `onMove(from, to)`(行につまみを付けて並べ替える) |
| `List.Row` | `to` `onPress` `subtitle` `detail` `leading` `accessory` `destructive` `disabled` `actions`(左へのスワイプで出る操作) |
| `VirtualRows` | `items` `keyOf` `onEndReached` `estimate` `name`。中身は `(item, index) => <List.Row>`。画面の近くの行だけを描くので、何千行でも軽い |
| `Button` | `onPress` `variant`(`filled` `tinted` `plain`) `destructive` |
| `Switch` | `checked` `onChange` `label` `name` `disabled` |
| `SegmentedControl` | `value` `options` `onChange` `label` |
| `SearchField` | `value` `onChange` `placeholder` `onSubmit` |
| `EmptyState` | `title` `message` `icon` `action` |
| `TextField` | `label` `value` `onChange` `error` `help` `multiline`(文字に合わせて伸びる) `inputRef` と、`input` の属性。`List` の行としても単独でも使う。改行キーは `enterKeyHint` で変える |
| `Checkbox` | `label` `checked` `onChange` `indeterminate` `name` `disabled` |
| `CheckboxRow` | 行全体がチェックボックスになる `List` の行。`subtitle` と `Checkbox` のprops(`label` の代わりに中身) |
| `RadioGroup` | `label` `value` `options` `onChange` `name`。`List.Section` の中に置く |
| `Slider` | `label` `value` `onChange` `onCommit`(指を離したとき) `min` `max` `step` `valueText` |
| `Stepper` | `label` `value` `onChange` `min` `max` `step`。値は行の `detail` などに出す |
| `ProgressBar` | `label` `value`(0〜1。省くと終わりの分からない進捗) |
| `Spinner` | `label` `size`(`small` `large`) |
| `Skeleton` `SkeletonRows` | `width` `height` `circle` / `count` `leading` `subtitle`。`SkeletonRows` は `List` の中に置く |
| `Card` | `to` `onPress`(どちらかがあると全体が1つのボタン) |
| `Tag` | `tone`(`neutral` `tint` `success` `warning` `destructive`) |
| `Chip` `ChipGroup` | `selected` `onPress` `onRemove` `disabled` / `label` |
| `Badge` | `label`(読み上げる言葉) `count`(省くと点) |
| `Avatar` | `name` `src` `size` |

`actions` は `{ title, onPress, icon, destructive, color }` の配列で、先頭が画面の端に来ます。長くスワイプすると先頭の操作をそのまま実行します。`onPress` がPromiseを返すと、確認のアラートなどが終わるまで行は開いたまま待ちます。

`onMove` を渡している間は、スワイプの操作は出ません。`onMove` の中で並び順をすぐに変えてください(サーバーへの保存は後からにします)。つまみをタップすると、ドラッグできない人のために「上へ移動」などのメニューが出ます。

`VirtualRows` は `List` か `List.Section` の中に置きます。行の高さはそろっていなくてよく、上に行を足しても見えている行は動きません。休眠から戻ると同じ行の同じ位置に戻ります。1件につき要素を1つだけ描き、画面の外で消えて困る状態は行の中に持たないでください。`onMove` とは一緒に使えません。

使わない部品のコードとCSSは、ビルドした資産に入りません。

### ルーターとストアの橋渡し

`@mnwui/adapters` は、Webアプリとして書いたコードを画面の中で動かします。同じパスのまま検索条件などを変えるとその画面に留まり、別のパスへ移るとネイティブの画面が開きます。対応する範囲は[対応表](compatibility.md)にあります。

| import | 使い方 |
|---|---|
| `@mnwui/adapters/routers` | Viteの `plugins` に `routerAdapter()` を足す。`<BrowserRouter>`、`createBrowserRouter`、`history`、TanStack Routerの `<RouterProvider>` を、アプリのコードを変えずに画面で動かす。`mnwui add` は最初から足す |
| `@mnwui/adapters/react-router` | `routerAdapter()` を使わずに書く場合。`<BrowserRouter>` を `<ScreenRouter>` に、`<RouterProvider router={createBrowserRouter(routes)}>` を `<ScreenRouterProvider routes={routes}>` に替える |
| `@mnwui/adapters/tanstack-router` | 同じく、`<RouterProvider router={router}>` を `<ScreenRouterProvider router={router}>` に替える |
| `@mnwui/adapters/wouter` | ルートを `<ScreenRouter>` で囲む |
| `@mnwui/adapters/next` | Viteの `plugins` に `nextAdapter()` を足す。`next/link` などのimportはそのままで動く |
| `@mnwui/adapters/next/page` | `nextPage(Page)`。`params` と `searchParams` を受け取るページを画面の `component` にする |
| `@mnwui/adapters/api` | `connectApi({ '/api': 'https://shop.example.com' })` を `startApp` の前に呼ぶ。`fetch('/api/…')` やaxiosの通信をそのサーバーへ送る。`{ auth: true }` でトークンも付ける。`/shop.v1.` のように点で終わる接頭辞は、gRPC-Webの `/shop.v1.Cart/Get` にも当たる。サーバーには[CORSの設定](#apiサーバーの設定)が要る |
| `@mnwui/adapters/queries` | `shareQueries(new QueryClient())`。TanStack Queryのキャッシュを全画面でそろえ、`invalidateQueries` をほかの画面にも届ける |
| `@mnwui/adapters/stores` | `shareStore(name, store, keys)` で、ZustandやReduxの指定した値を全画面でそろえる。値はJSONにできるものに限る。Reduxは `sharedReducer(rootReducer)` も使う。Jotaiは `atomWithStorage(key, 初期値, sharedStorage())` |

```ts
export const useCart = create<Cart>()((set) => ({ items: [], add: (id) => set((s) => ({ items: [...s.items, id] })) }));
shareStore('cart', useCart, ['items']);
```

### コマンド

| コマンド | 役割 |
|---|---|
| `mnwui new <フォルダ>` | Web、iOS、Androidのそろった新しいアプリを作る |
| `mnwui add [フォルダ]` | 既存のReactアプリに `mobile` フォルダを足す。元のコードとビルドには触らない |
| `mnwui check [フォルダ]` | アプリの中では動かない書き方を、直し方と一緒に出す |
| `mnwui store [フォルダ]` | [ストアに出す前に](store-review.md)、断られる設定を見つける |

`new` と `add` は `--title` でアプリの名前、`--id` でBundle IDと `applicationId` を決めます。

`check` と同じ検査はViteプラグインにも入っていて、開発サーバーとビルドで警告します。画面を開けない書き間違い(`src/screens/` で `defineScreen` を使わずに default export したファイル、画面のないタブ、画面が1つもないこと)も警告します。`mnwui({ check: false })` で止まります。1か所だけ止めるときは、その行か1つ上の行に `// mnwui-ignore` と書きます。`mnwui({ jsxInJs: true })` は `.js` ファイルの中のJSXを通します。

対応する言語とタイトルの翻訳は `mnwui({ locales })` に書きます。[多言語と右から左の表示](guides/languages.md)を参照してください。

### 復元

`name` か `id` を持つ入力欄の値(パスワードを除く)とスクロール位置は、何も書かなくても復元されます。

### ブラウザとテスト

ネイティブのシェルがなければブラウザ用シェルが動き、`npx vite` だけで画面を確認できます。アプリ独自のモジュールの代わりは `startApp({ browser })` に渡します。タブは画面の下端に並びます。ログインが必要なAPIを試すときは、`login()` の後に `authFetch` が付けるトークンを渡します。`import.meta.env.DEV` の外に書くと、配布するバンドルにトークンが入ります。

```tsx
void startApp({
  screens, bundleVersion,
  browserAccessToken: import.meta.env.DEV ? () => ({ token: import.meta.env.VITE_DEV_TOKEN }) : undefined,
});
```

テストには `@mnwui/testing` を使います。書き方は[テストの書き方](testing.md)にあります。

## iOS

```swift
import MNWUI

let shell = Shell(configuration: ShellConfiguration(
    webDirectory: Bundle.main.url(forResource: "web", withExtension: nil)!
))
window.rootViewController = shell.rootViewController
window.makeKeyAndVisible()
shell.start(in: window)
```

OSに終了させられたあと同じ画面に戻すには、シーンの復元に状態を渡します。

```swift
func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
    let shell = Shell(configuration: configuration, restoring: session.stateRestorationActivity)
    // …
}

func stateRestorationActivity(for scene: UIScene) -> NSUserActivity? { shell.stateRestorationActivity }
```

`Info.plist` に `NSCameraUsageDescription` と `NSLocationWhenInUseUsageDescription` を書きます。SDKにそのコードがあるため、使わないアプリにもApp Storeが[求めます](store-review.md#用途の説明文)。`authenticate` を使うなら `NSFaceIDUsageDescription`、画面で録音するなら `NSMicrophoneUsageDescription` も書きます。説明文がない機能を呼ぶと `unavailable` のエラーになります。

## Android

```kotlin
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val shell = Shell(this, ShellConfiguration(webAssets = "web"))
        setContentView(shell.view)
        shell.start()
    }
}
```

`Application.onCreate` で `Shell.prewarm(this)` を呼ぶと、WebViewの重い起動処理が裏のスレッドで進みます。

`onCreate` の中で `start()` を呼ぶと、最初の画面に見せるものができるまで、OSの起動画面が残ります。見せるものとは、画面、そのスケルトン、エラー画面のどれかです。どれも遅いときは、くるくるを出して起動画面を終えます。長くても、`start()` から約3秒です。同じウィンドウにシェル以外のビューを置いた場合は、それも同じ時に出ます。ダークモードの切り替えなどでActivityが作り直されるときは、起動画面の代わりに、直前の画面が残ります。

テーマは `Theme.Material3` の系統を使います。OSに終了させられたあとも同じ画面に戻る処理は、Activityの保存状態を使ってSDKが行います。保存する量には上限があり、超えたときは画面の並びだけを戻します。大きなデータは `useScreenState` に入れず、クエリか共有状態に置いてください。使う機能に応じて、カメラ、位置情報、通知の権限をアプリのマニフェストに書きます。

## 両OS共通の設定

必須なのはWeb資産の場所だけで、マニフェストとタブは資産の中の `mnwui.json` から読みます。

| `ShellConfiguration` | 既定値 | 役割 |
|---|---|---|
| `manifest` | `mnwui.json` | ルートとタブの差し替え |
| `devServer` | なし | Vite開発サーバーのURL。配布用のビルドでは無視する |
| `externalBaseURL`(Androidは `externalBaseUrl`) | なし | `external` のルートを開くときの前半のURL。`/help` なら `https://example.com` を補う |
| `readyTimeout` | 150ms | readyを待つ上限 |
| `liveWindow` | 2 | 各スタックで生かしておく画面数 |
| `spareCount` | 1 | 待機させる予備WebViewの数 |
| `updates` | なし | Webバンドルの更新の配信元と公開鍵(後述) |
| `session` | なし | アクセストークン、ログイン、ログアウトの実装。利用者のID(`userID`、Androidは `userId`)を足すと、同じ人の再ログインで送信待ちの書き込みが残る |
| `push`(Androidのみ) | なし | 通知の受け取り元。Firebaseなら `mnwui-fcm` の `FcmPush()` |
| `showsNotificationsInForeground` | `true` | アプリを開いている間に届いた通知も表示する |
| `followsWebTheme` | `true` | `mnwui.json` の `theme` の色をネイティブのバーにも使う |
| `tintColor`(iOSのみ) | なし | ネイティブの部品の強調色。`theme` より優先する |
| `nativeScreens` | 空 | `native` の名前からネイティブ画面を作る関数 |
| `configureModules` | なし | SDKのモジュールの差し替え |
| `extensions` | なし | [アプリ独自のモジュール](native-modules.md) |
| `onMetric` | なし | 計測イベントの受け取り |
| `telemetry` | なし | 本番の性能とエラーの集計と送信。[運用ガイド](monitoring.md)に設定と届く項目がある |

シェルが出す文言(エラー画面、WebViewの更新の案内、再試行、キャンセルなど)は22言語分あります。変えるときは、iOSは `strings`、Androidは `mnwui_` で始まる文字列リソースを上書きします。[多言語と右から左の表示](guides/languages.md#シェルの文言)に例があります。

色は `mnwui({ theme: { color: '#0a7d4f' } })` で、Webの部品とネイティブのバーをまとめて変えます([色を合わせる](guides/components.md#色を合わせる))。CSSで細かく変えるときは `--mnwui-tint`、その上の文字の `--mnwui-on-tint`、Androidの `tinted` のボタンと選択中の項目の `--mnwui-tonal` `--mnwui-on-tonal` です。

| `Shell` | 役割 |
|---|---|
| `open(url)` | ディープリンクを開く |
| `open(url, from)` | ネイティブの画面から別の画面を開く |
| `close(screen, result)` | ネイティブの画面を閉じ、開いた画面に結果を渡す |
| `status` | 画面のURLと開き方と状態、生存中・予備・休眠の数 |
| `store` | 共有状態の読み書き |
| `send(event, screen)` | アプリ独自のイベントを1画面か全画面に送る |
| `language` `setLocale(tag)` | アプリの言語と、その変更 |
| `context`(Androidのみ) | アプリの言語のリソースを持つActivityの `Context` |
| `strings`(iOSのみ) | シェルが出す文言。アプリの言語のもの |
| `sessionChanged(loggedIn)` | ネイティブ側で起きたログイン・ログアウトを全画面に知らせる |
| `checkForUpdates()` | Webバンドルの更新をいま確かめる |
| `debug.killVisibleWebView()` | 表示中のWebViewのプロセスを落とす(開発ビルドのみ) |
| `debug.simulateMemoryWarning()` | メモリ警告と同じ処理を走らせる(開発ビルドのみ) |

| iOSの `PushNotifications.shared` | 役割 |
|---|---|
| `install()` | 通知のデリゲートになる。`didFinishLaunching` の中で呼ぶ。独自のデリゲートを使うアプリは呼ばずに、`willPresent` と `didReceive` をこのオブジェクトへ渡す |
| `didRegister(deviceToken:)` `didFailToRegister(error:)` | APNsへの登録の結果を渡す |

| Android | 役割 |
|---|---|
| `PushNotifications.receive(context, notification, channelId, count)` | Firebase以外から届いた通知を表示し、画面に伝える |
| `PushProvider` | Firebase以外の通知サービスをつなぐ口 |
| `FcmPush.receive(context, message)` | 独自の `FirebaseMessagingService` から、届いたメッセージを渡す |

Androidの通知のアイコンは `mnwui_push` というdrawable、チャンネルの名前は文字列リソース `mnwui_push_channel_name` を上書きして変えます。

## APIサーバーの設定

画面のオリジンはiOSが `mnwui://app`、Androidが `https://app.mnwui.invalid` です。画面から `fetch` するAPIは、この2つを `Access-Control-Allow-Origin` で許可し、`Authorization` ヘッダーを受け入れてください。Cookieは使いません。

## 利用者のデータと安全性

- **ブリッジ**: 使えるのは、同梱したバンドル、署名を確かめた更新、`devServer` のページだけです。その中で動くコードはすべて、トークンと `storage` を読めます。そのため、ビルドした画面はバンドルの外のスクリプトを実行しません。どうしても要るときだけ、`mnwui({ scripts: "'self' https://js.example.com" })` のように許すものを並べます。外のページは `openExternal` で開いてください。
- **ログインとログアウト**: どちらでも、共有しているクエリのキャッシュを消します。ログインでは、表示中の画面がデータを取り直します。`useAppState` と `storage` の値は消えません。利用者ごとの値は `logout` の処理で消してください。
- **ディープリンク**: ほかのアプリやWebサイトも好きなURLで開けます。購入や削除のような操作は、開いただけで実行せず、画面で確かめてください。
- **入力欄**: 画面を作り直すときのために入力を保存します。パスワードと、`autocomplete` が `one-time-code` やカード番号の欄は保存しません。ほかにも残したくない欄は、`name` と `id` を付けなければ保存されません。

## 計測イベント

`onMetric` に届く名前と値は両OSで同じです。画面に関わるイベントには、`url` と、その型の `route`(`/items/:id`。どのルートにも合わなければ `unmatched`)が付きます。予備のWebViewで起きたものには付きません。

`url`、`message`、`stack` には利用者の情報が入ることがあります。外へ送るなら、それらを除いて集計する[`telemetry`](monitoring.md)を使ってください。

| 名前 | 値 | 起きたこと |
|---|---|---|
| `launch.firstReady` | `ms`, `ok` | 起動から最初の画面が描けた。`ok` が偽なら、エラー画面か60秒の時間切れ |
| `push` | `presentation`, `via`(`ready` か `timeout`), `spareHit`、`ahead`(指が触れている間に描き始めていた)と各時刻 | 画面を開いた |
| `stack` | `depth`, `live`, `spares` | 積んだ画面と生きているWebViewの数が変わった |
| `webview.warm` | `wv`, `ms`, `reused` | 予備のWebViewが使えるようになった。`reused` は、閉じた画面のWebViewを使い回したもの(iOSのみ) |
| `webview.terminated` | `wv` | WebViewのプロセスが終了した |
| `webview.loadFailed` | `wv`, `message` | ページを読めなかった |
| `runtime.error` | `wv`, `error`, `message`, `stack` | JavaScriptで捕まえられなかったエラー。`error` は `TypeError` などのクラス名 |
| `screen.render`, `screen.restore` | `wv`, `hit`, `ms`, `frameVia`, `receivedAt`, `committedAt`, `readyAt` | 画面を描いた、または休眠や終了から描き直した。最後の3つはWebが描画を受け取り、反映し、表示した時刻 |
| `screen.hibernate` | `wv` | 画面を休眠させた |
| `screen.recover` | `crashes`, `visible` | 終了したWebViewを作り直した。`visible` は、いちばん手前の画面だったか |
| `screen.failed` | `reason`, `message`, `error`, `stack` | エラー画面を出した。`reason` は `loader_failed`、`render_failed`、`route_not_found`、`component_error`(描いたあとの例外)、`crashed`、`webview_too_old`(Androidのみ)など。`error` と `stack` は `component_error` のときだけ |
| `app.memoryWarning` | なし | メモリ警告で予備と裏の画面を手放した |
| `update` | `result` か、`error` と `reason` | Webバンドルの更新を確かめた。`reason` は `network`、`http_404` など、`untrusted`(署名が違う)、`corrupt`(中身が壊れている)、`other` |
| `update.reverted` | なし | 最初の画面を描けない版を捨て、前の版に戻って起動した |

`mark()` で送ったイベントには `wv` と `data` が付きます。

## Webバンドルの更新

アプリには公開鍵と配信元を渡します。取得は最初の画面が出たあと裏で進み、次のコールドスタートで切り替わります。

```swift
configuration.updates = UpdateConfiguration(url: URL(string: "https://cdn.example.com/app-1/release.json")!, publicKey: "MFkw…")
```

```kotlin
ShellConfiguration(updates = UpdateConfiguration(url = "https://cdn.example.com/app-1/release.json", publicKey = "MFkw…"))
```

配信はCLIが作るディレクトリを静的ファイルとして置くだけです。変わったファイルだけを、前の版との差分で端末に落とします。鍵の準備から、段階配信、ロールバック、鍵の交換までの手順は[Webバンドルの更新を配る](updates.md)にあります。

```sh
npx mnwui-release keygen --key release-key.pem             # 公開鍵を表示する。秘密鍵はCIのシークレットへ
npx mnwui-release publish dist --out cdn --rollout 0.1     # 10%の端末へ
npx mnwui-release rollout 1 --out cdn                      # 全端末へ
npx mnwui-release rollback 1.0.0 --out cdn                 # 前の版へ戻す
npx mnwui-release resign --out cdn --key old.pem --key new.pem  # 新しい鍵の署名も付ける
npx mnwui-release status --out cdn                         # いま配っている版
```

- `minShellVersion` を満たさない端末と段階配信の対象外の端末は、一覧の中で次に新しい版を受け取ります。
- 最初の画面を描けないまま2回起動に失敗した版は端末が自分で捨て、直前の版に戻ります。
- 一度入れた版より前に署名された版は入れません。`rollback` は新しい時刻で署名し直すので届きます。
- アプリ本体に同梱したバンドルのほうが新しければ、同梱版を使います。

## ルートの照合

左から順に比べ、最初に違うところで「固定の文字列 > `:param` > `*`」の順に優先します。宣言の順番には左右されません。3言語とも `packages/bridge/fixtures/routes.json` で同じ結果になることを確かめています。
