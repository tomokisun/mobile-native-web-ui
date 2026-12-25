# 公開API

SDKを使うアプリが触れる面を1枚にまとめたものです。型の正は `packages/bridge/src/contract.ts` で、Swift・Kotlin・Web側の型はそこから `npm run generate` で作ります。

## 配置

| 場所 | 中身 |
|---|---|
| `packages/bridge` | `@mnwui/bridge`。ブリッジの定義(`contract.ts`)、通信路、ブラウザ用シェル、テスト用シェル |
| `packages/react` | `@mnwui/react`。画面の定義、フック、UIキット、ランタイム |
| `packages/vite` | `@mnwui/vite`。画面を集めて `mnwui.json`(ルートマニフェスト)を作るViteプラグイン |
| `packages/codegen` | `contract.ts` からSwift・Kotlinを生成 |
| `ios` | Swift Package `MNWUI`(iOS 17以降) |
| `android` | Gradleプロジェクト。`:mnwui`(minSdk 29)と、Android SDKなしでテストできる `:contract` |
| `demo` | 全機能を使うデモアプリ |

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

`src/screens/` 以下で `defineScreen(...)` をdefault exportしたファイルが1画面になります。`route`、`presentation`、`options`、`preload`、`native` はビルド時に読むので、リテラルか同じファイルの定数で書きます。

```tsx
const loader = ({ params }) => query(['item', params.id], () => api.getItem(params.id));

export default defineScreen({
  route: '/items/:id',
  presentation: 'push',          // push | modal | sheet | tab-root | external
  options: { title: '商品詳細' },
  preload: true,                 // 予備のWebViewでチャンクを先に評価する
  native: 'itemDetail',          // この名前のネイティブ画面があるシェルでは、そちらで開く
  loader,
  component: ItemDetail,
  skeleton: ItemSkeleton,        // loaderが遅いときに表示。省くとネイティブのスピナー
});
```

TypeScriptの設定では `allowImportingTsExtensions` と `noEmit` を有効にし、`types` に `@mnwui/vite/client` を足します。

### フック

| API | 役割 |
|---|---|
| `useNavigation()` | `push` `present` `replace` `pop` `popToRoot` `dismiss` `setResult` `switchTab` `share` |
| `useRoute()` | `params` `query` `url` `pattern` |
| `useLoaderData<typeof loader>()` | loaderの結果。`query()` を返したものは更新に追従する |
| `useScreenOptions({...})` | タイトル、左右のボタン(`onPress`、`menu`)、`onBack`(戻るガード)、`onRefresh`(引っ張って更新) |
| `useScreenLifecycle({...})` | `onAppear` `onDisappear` `onFocus` `onBlur` `onAppState` `onMemoryWarning` `onDeepLink` |
| `useScreenState(key, initial)` | 休眠やプロセス終了をまたいで残る状態 |
| `useScreenResult(fn)` | 開いた画面の結果。自分が休眠した場合も届く |
| `useAppState(key, initial)` | 全画面で共有する状態。正はネイティブが持つ |
| `useNative()` | `alert` `actionSheet` `menu` `datePicker` `toast` `haptics` `share` `pickImage` `getPosition` `authenticate` `getPermission` `requestPermission` `storage` `login` `logout` `openExternal` `openSettings` `supports` |

`nav.push()` と `nav.present()` は、開いた画面が閉じたときに、その結果で解決します。

フック以外に `query` `invalidateQueries` `authFetch` `getAccessToken` `appState` `mark` があります。部品は `Link` `List`(`List.Section`、`List.Row`) `Switch` `SegmentedControl` `SearchField` `Button` `EmptyState` です。

`name` か `id` を持つ入力欄の値(パスワードを除く)とスクロール位置は、何も書かなくても復元されます。

### ブラウザとテスト

ネイティブのシェルがなければブラウザ用シェルが動き、`npx vite` だけで画面を確認できます。単体テストでは `@mnwui/bridge/testing` の `installTestShell()` を使います。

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

## 両OS共通の設定

必須なのはWeb資産の場所だけで、マニフェストとタブは資産の中の `mnwui.json` から読みます。

| `ShellConfiguration` | 既定値 | 役割 |
|---|---|---|
| `manifest` | `mnwui.json` | ルートとタブの差し替え |
| `devServer` | なし | 開発ビルドで読み込むVite開発サーバーのURL |
| `readyTimeout` | 150ms | readyを待つ上限 |
| `liveWindow` | 2 | 各スタックで生かしておく画面数 |
| `spareCount` | 1 | 待機させる予備WebViewの数 |
| `session` | なし | アクセストークン、ログイン、ログアウトの実装 |
| `nativeScreens` | 空 | `native` の名前からネイティブ画面を作る関数 |
| `configureModules` | なし | ブリッジのモジュールの差し替え |
| `onMetric` | なし | 計測イベントの受け取り |

| `Shell` | 役割 |
|---|---|
| `open(url)` | ディープリンクを開く |
| `status` | 画面のURL、生存中・予備・休眠の数 |
| `store` | 共有状態の読み書き |
| `sessionChanged(loggedIn)` | ネイティブ側で起きたログイン・ログアウトを全画面に知らせる |
| `debug.killVisibleWebView()` | 表示中のWebViewのプロセスを落とす(開発ビルドのみ) |
| `debug.simulateMemoryWarning()` | メモリ警告と同じ処理を走らせる(開発ビルドのみ) |

## ルートの照合

左から順に比べ、最初に違うところで「固定の文字列 > `:param` > `*`」の順に優先します。宣言の順番には左右されません。3言語とも `packages/bridge/fixtures/routes.json` で同じ結果になることを確かめています。
