# 導入ガイド

このリポジトリの外にあるアプリへMobileNativeWebUIを組み込む手順です。画面はReactで1回書き、iOSとAndroidのアプリに同梱します。

できあがりは [`examples/starter`](../examples/starter) にあります。CIがこのアプリをリポジトリの外で組み立て、iOSシミュレータとAndroidエミュレータで動かしています。

> まだnpmとMaven Centralには公開していません。公開までは「[公開前に試す](#公開前に試す)」の手順でパッケージを用意してください。

## コマンドで作る

```sh
npx @mnwui/cli new my-app   # 新しいアプリ
npx @mnwui/cli add          # 既存のReactアプリのフォルダで実行する
```

`add` は `mobile/` に `web`、`ios`、`android` を作り、元のコンポーネントを読み込んで画面にします。元のアプリがNext.jsやwebpackで動いていても、そのビルドは変わりません。Vite 8を使うのは `mobile/web` だけです。

使っているライブラリやルーターが動くかどうかは[対応表](compatibility.md)で確かめられます。手作業で組み込む場合は、次の節から順に進めます。

## 必要な環境

| 対象 | 条件 |
|---|---|
| Web | Node.js 22以上、React 18.3以上、Vite 8 |
| iOS | iOS 17以上、Swift 6対応のXcode |
| Android | minSdk 29以上、compileSdk 36以上、Kotlin 2.2以上。端末のWebViewは109以上 |

フォルダは次の形を前提に説明します。

```text
my-app/
  web/       Reactの画面
  ios/       Xcodeプロジェクト
  android/   Gradleプロジェクト
```

## 1. Webの画面を作る

```sh
mkdir web && cd web
npm init -y
npm install @mnwui/react react react-dom
npm install -D @mnwui/testing @mnwui/vite @vitejs/plugin-react vite vitest happy-dom typescript @types/react @types/react-dom
```

`package.json` に `"type": "module"` を足し、次のファイルを置きます。

`vite.config.ts` にタブと、Reactの画面を持たないルートを書きます。

<!-- examples/starter/web/vite.config.ts -->
```ts
import { mnwui } from '@mnwui/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), mnwui({
    bundleVersion: '1.0.0',
    tabs: [{ id: 'home', title: 'ホーム', url: '/', systemIcon: 'house' }],
    routes: [{ pattern: '/about', presentation: 'push', native: 'about', options: { title: 'このアプリについて' } }],
  })],
  test: { environment: 'happy-dom' },
});
```

`tsconfig.json` の `types` に `@mnwui/vite/client` を入れます。

<!-- examples/starter/web/tsconfig.json -->
```json
    "types": ["vite/client", "@mnwui/vite/client"]
```

`index.html` に `root` を置き、`src/main.tsx` から起動します。ヘッダーやルーターは書きません。

<!-- examples/starter/web/index.html -->
```html
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
```

<!-- examples/starter/web/src/main.tsx -->
```tsx
import { startApp } from '@mnwui/react';
import { bundleVersion, screens } from 'virtual:mnwui/screens';

void startApp({ screens, bundleVersion });
```

`src/screens/` のファイル1つが1画面です。

<!-- examples/starter/web/src/screens/item.tsx -->
```tsx
import { List, defineScreen, query, useLoaderData, useScreenOptions, type LoaderArgs } from '@mnwui/react';
import { api } from '../api';

const loader = ({ params }: LoaderArgs) => query(['item', params.id], () => api.getItem(params.id));

export default defineScreen({
  route: '/items/:id',
  preload: true,
  loader,
  component: Item,
});

function Item() {
  const item = useLoaderData<typeof loader>();
  useScreenOptions({ title: item.name });
  return (
    <List>
      <List.Section>
        <List.Row detail={`${item.price}円`}>価格</List.Row>
      </List.Section>
    </List>
  );
}
```

`npx vite` を実行すると、ブラウザだけで画面を確認できます。ネイティブに渡すのは `npx vite build` が作る `web/dist` です。

## 2. iOSに組み込む

1. Xcodeの **File > Add Package Dependencies** で `https://github.com/tomokisun/mobile-native-web-ui` を入れ、`MNWUI` をアプリのターゲットに足します。
2. `web/dist` をプロジェクトにドラッグし、**Reference files in place** の **folder** として追加します。中身が変わっても追加し直す必要はありません。
3. SwiftUIのテンプレートで作ったアプリは、`@main` の付いた `App` を次のコードに置き換えます。

<!-- examples/starter/ios/Starter/App.swift -->
```swift
@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication, configurationForConnecting session: UISceneSession, options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let configuration = UISceneConfiguration(name: nil, sessionRole: session.role)
        configuration.delegateClass = SceneDelegate.self
        return configuration
    }
}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private var shell: Shell?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        var configuration = ShellConfiguration(webDirectory: Bundle.main.url(forResource: "dist", withExtension: nil)!)
        configuration.session = Session()
        configuration.nativeScreens["about"] = { _ in UIHostingController(rootView: AboutView()) }
        #if DEBUG
        configuration.devServer = ProcessInfo.processInfo.environment["DEV_SERVER"].flatMap(URL.init(string:))
        #endif

        let shell = Shell(configuration: configuration, restoring: session.stateRestorationActivity)
        let window = UIWindow(windowScene: scene)
        window.rootViewController = shell.rootViewController
        window.makeKeyAndVisible()
        shell.start(in: window)
        self.shell = shell
        self.window = window
        if let url = options.urlContexts.first?.url { shell.open(url) }
    }
```

`Session` は[ログイン](#ログイン)、`nativeScreens` は[ネイティブの画面](#ネイティブの画面)の節で説明します。どちらも不要なら省けます。

`Info.plist` には `UIApplicationSceneManifest` が必要です。Xcodeのテンプレートでは最初から入っています。カメラと位置情報の[用途の説明文](store-review.md#用途の説明文)も書きます。使わないアプリでも、App Storeに出すときに要ります。

iPadにも対応するなら、`UISupportedInterfaceOrientations~ipad` に4方向すべてを並べます。画面分割やウインドウのサイズ変更に必要です。

## 3. Androidに組み込む

`app/build.gradle.kts` に依存を足します。

<!-- examples/starter/android/app/build.gradle.kts -->
```kotlin
    implementation("io.github.tomokisun:mnwui:0.1.0")
    implementation("com.google.android.material:material:1.12.0")
```

同じファイルで、`web/dist` をAPKの `assets/web` に入れます。

<!-- examples/starter/android/app/build.gradle.kts -->
```kotlin
/** Puts the Vite build output into the APK as `assets/web`. */
abstract class WebAssets : DefaultTask() {
    @get:InputDirectory
    abstract val dist: DirectoryProperty

    @get:OutputDirectory
    abstract val output: DirectoryProperty

    @get:Inject
    abstract val files: FileSystemOperations

    @TaskAction
    fun copy() {
        files.sync {
            from(dist)
            into(output.dir("web"))
        }
    }
}

androidComponents {
    onVariants { variant ->
        val webAssets = tasks.register<WebAssets>("${variant.name}WebAssets") {
            dist = layout.projectDirectory.dir("../../web/dist")
        }
        variant.sources.assets?.addGeneratedSourceDirectory(webAssets, WebAssets::output)
    }
}
```

テーマは `Theme.Material3` の系統で、アクションバーのないものにします。

<!-- examples/starter/android/app/src/main/res/values/themes.xml -->
```xml
    <style name="Theme.Starter" parent="Theme.Material3.DayNight.NoActionBar" />
```

Activityはシェルを置くだけです。`Shell.prewarm` はWebViewの起動処理を裏で始めます。

<!-- examples/starter/android/app/src/main/kotlin/com/example/starter/MainActivity.kt -->
```kotlin
class StarterApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        Shell.prewarm(this)
    }
}

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val shell = Shell(
            this,
            ShellConfiguration(
                webAssets = "web",
                devServer = BuildConfig.DEV_SERVER,
                session = Session(this),
                nativeScreens = mapOf("about" to { TextView(this).apply { text = "バージョン 1.0.0" } }),
            ),
        )
        setContentView(shell.view)
        shell.start()
        if (savedInstanceState == null) intent.data?.let(shell::open)
        addOnNewIntentListener { it.data?.let(shell::open) }
    }
}
```

マニフェストでは、`<application>` に `android:enableOnBackInvokedCallback="true"`、Activityに `android:windowSoftInputMode="adjustResize"` を付けます。前者で「戻る」の予告アニメーションが、後者でキーボードを避ける動きが有効になります。

Activityには次の `configChanges` も付けます。付けないと、回転や折りたたみ端末の開閉、画面分割のたびにActivityが作り直され、画面はすべて読み込み直しになります。

<!-- examples/starter/android/app/src/main/AndroidManifest.xml -->
```xml
            android:configChanges="keyboard|keyboardHidden|navigation|orientation|screenLayout|screenSize|smallestScreenSize"
```

文字サイズとダークモード(`fontScale`、`uiMode`)は入れません。この2つは作り直しで反映されます。

タブは、幅が600dp以上か高さが480dp未満のウインドウでは、下ではなく画面の横に並びます。アプリ側の設定は要りません。

R8の縮小はそのまま使えます。ProGuardのルールを足す必要はありません。

## 開発サーバーにつなぐ

`npx vite --host` を動かしたまま、アプリのデバッグビルドから開発サーバーを読みます。

**iOS**: Xcodeのスキームの環境変数 `DEV_SERVER` に `http://localhost:5173` を入れます。`Info.plist` で `NSAppTransportSecurity` の `NSAllowsLocalNetworking` を有効にします。

**Android**: `./gradlew installDebug -PdevServer=http://10.0.2.2:5173` で入れます。`BuildConfig.DEV_SERVER` は次の設定で作り、`src/debug/AndroidManifest.xml` で `android:usesCleartextTraffic="true"` を付けます。

<!-- examples/starter/android/app/build.gradle.kts -->
```kotlin
        debug {
            val devServer = providers.gradleProperty("devServer").orNull
            buildConfigField("String", "DEV_SERVER", devServer?.let { "\"$it\"" } ?: "null")
        }
```

保存すると、開いている画面がその場で変わります。入力中の文字、スクロール、`useState` の値は残ります。`loader` を直せばデータを読み直し、タイトルや `presentation` を直せばネイティブ側にも届きます。画面以外のファイルを直して差し替えられないときは、画面を読み直して同じ場所に戻ります。

| 直したもの | 必要な操作 |
|---|---|
| 画面、部品、CSS、ルート | なし |
| `vite.config.ts` のタブ | Webをビルドし、アプリを入れ直す |
| SwiftとKotlinのコード | アプリを入れ直す |

エラーが起きると、画面の上に内容とソースの行を表示します。同じ内容がVite側のターミナルにも出ます。直して保存すれば表示は消えます。開発サーバーにつながらないときは、エラー画面にURLと理由が出ます。サーバーを起動すると、数秒で自動的に読み直します。

`http://localhost:5173/__mnwui/dev` は開発者向けのページです。つながっている端末ごとに、画面のスタック、WebViewの数、ブリッジの通信、計測値、エラーを見られます。アクセストークンとストレージの値は伏せてあります。

`devServer` は配布用のビルドでは無視されます。開発者向けのページもエラーの表示も、ビルドしたWeb資産には入りません。

デバッグビルドでは、SafariのWebインスペクタと `chrome://inspect` でも画面を調べられます。

## 手元のAPIサーバーにつなぐ

パソコンで動かしているAPIは、iOSシミュレータとAndroidのアプリから `http://localhost:8787` のように `localhost` で呼びます。Androidでは、先に端末のポートをパソコンへつなぎます。

```sh
adb reverse tcp:8787 tcp:8787
```

Androidのビルドした画面は `https` のページなので、`http://10.0.2.2:8787` のような `localhost` 以外の `http` は止められ、`Failed to fetch` になります。`http` を呼べるのは、`src/debug/AndroidManifest.xml` に `android:usesCleartextTraffic="true"` のあるデバッグビルドだけです。配布するアプリでは `https` を使います。

## ログイン

トークンはネイティブが持ち、画面は `authFetch` で使います。401が返ると、SDKが `forceRefresh` を付けて1回だけ取り直します。

<!-- examples/starter/ios/Starter/Session.swift -->
```swift
final class Session: SessionProvider {
    private var token = Keychain.read() {
        didSet { Keychain.write(token) }
    }

    /// Decides whose waiting writes these are, so it must differ for every user.
    var userID: String? { token == nil ? nil : "demo-user" }

    func accessToken(forceRefresh: Bool) async throws -> AccessToken {
        AccessToken(token: token)
    }

    func login(from viewController: UIViewController) async throws -> Bool {
        token = "demo-token"
        return true
    }

    func logout() async throws {
        token = nil
    }
}
```

<!-- examples/starter/android/app/src/main/kotlin/com/example/starter/Session.kt -->
```kotlin
class Session(context: Context) : SessionProvider {
    // Only this app can read the file.
    private val preferences = context.applicationContext.getSharedPreferences("session", Context.MODE_PRIVATE)
    private var token: String?
        get() = preferences.getString("token", null)
        set(value) = preferences.edit().putString("token", value).apply()

    // Decides whose waiting writes these are, so it must differ for every user.
    override val userId: String? get() = token?.let { "demo-user" }

    override suspend fun accessToken(forceRefresh: Boolean) = AccessToken(token)

    override suspend fun login(activity: Activity): Boolean {
        token = "demo-token"
        return true
    }

    override suspend fun logout() {
        token = null
    }
}
```

`Keychain` は[ひな形の `Session.swift`](../examples/starter/ios/Starter/Session.swift) にある短い関数です。Reactの画面でログインを促す書き方は[ログイン](guides/login.md)にあります。

APIサーバーには[CORSの設定](public-api.md#apiサーバーの設定)が要ります。

## ネイティブの画面

ルートに `native: 'about'` を付け、同じ名前をシェルの `nativeScreens` に登録すると、そのルートだけSwiftUIやAndroidのViewで開きます。Reactの画面にも `native` を付けられます。その名前を登録していないアプリでは、Reactの画面のまま開きます。

## ディープリンク

iOSは `Info.plist` の `CFBundleURLTypes`、Androidはマニフェストの `intent-filter` でスキームを登録し、届いたURLを `shell.open` に渡します。`starter://items/2` は `/items/2` を開きます。起動中のiOSアプリには次の口から届きます。

<!-- examples/starter/ios/Starter/App.swift -->
```swift
    func scene(_ scene: UIScene, openURLContexts contexts: Set<UIOpenURLContext>) {
        if let url = contexts.first?.url { shell?.open(url) }
    }
```

## プッシュ通知

画面からは許可を求めて登録し、返ってきた宛先をサーバーに送ります。宛先は変わることがあるので、起動のたびに登録します。

```tsx
const { notifications, requestPermission } = useNative();
if ((await requestPermission('notifications')) === 'granted') {
  const { service, token } = await notifications.register();   // apns か fcm
  await authFetch('/devices', { method: 'POST', body: JSON.stringify({ service, token }) });
}
```

サーバーは通知のデータに `url` を入れます。タップすると、その画面がアプリの起動中でも未起動でも開きます。

**iOS**: Xcodeの **Signing & Capabilities** で **Push Notifications** を足し、`AppDelegate` に次のコードを書きます。

```swift
func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
    PushNotifications.shared.install()
    return true
}

func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken token: Data) {
    PushNotifications.shared.didRegister(deviceToken: token)
}

func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
    PushNotifications.shared.didFailToRegister(error: error)
}
```

APNsには `{ "aps": { "alert": { "title": "発送しました" } }, "url": "/orders/7" }` の形で送ります。Appleのアカウントがなくても、`xcrun simctl push booted <Bundle ID> payload.json` でシミュレータに届きます。

**Android**: Firebaseのプロジェクトを作り、`google-services.json` と `com.google.gms.google-services` プラグインをアプリに足してから、依存を1つ加えます。

```kotlin
implementation("io.github.tomokisun:mnwui-fcm:0.1.0")
```

`ShellConfiguration` に `push = FcmPush()` を渡します。受信するサービスと通知の権限は、依存と一緒に入ります。Activityには `android:launchMode="singleTop"` が必要です。ないと、通知のタップで開いていた画面が作り直されます。

FCMの `token` はFirebaseのインストールIDです。サーバーは送信先の `fid` に入れます。`data` に `"url": "/orders/7"` を加えます。

アプリの中での受け取り方は[公開API](public-api.md#プッシュ通知)にあります。

## 画面をテストする

`openScreen()` がネイティブの代わりをするので、画面はNode.jsだけでテストできます。

<!-- examples/starter/web/test/home.test.ts -->
```ts
test('商品の一覧を描く', async () => {
  const home = await openScreen('/');
  expect(home.title).toBe('商品');
  expect(document.body.textContent).toContain('マグカップ');
});
```

ログイン、通信エラー、画面をまたぐ流れのテストは[テストの書き方](testing.md)にあります。

## うまく動かないとき

| 症状 | 見るところ |
|---|---|
| 起動直後に落ちる(iOS) | `dist` がフォルダ参照としてアプリに入っているか。先に `npx vite build` を実行したか |
| Androidのビルドで `dist` がないと言われる | 先に `npx vite build` を実行したか |
| 「アップデートが必要です」と出る(Android) | 端末のAndroid System WebViewが109より古い。Google Playで更新する。エミュレータではAndroid 13以降のイメージを使う |
| エラー画面が出る | `onMetric` に届く `runtime.error` と `screen.failed` の `message` |
| APIだけ失敗する | [CORSの設定](public-api.md#apiサーバーの設定)。iOSとAndroidでオリジンが違います |
| ブラウザでは、APIがいつも401を返す | `native.login()` を呼んだか。`startApp` に `browserAccessToken` を渡したか。[ブラウザで試す](guides/login.md#ブラウザで試す) |
| 足した画面が「合うルートの画面がありません」になる | そのファイルが `src/screens/` にあり、`defineScreen(...)` を `export default` しているか。リンクのパスが `route` と合っているか |
| ビルドしたアプリだけ、手元のAPIにつながらない | [手元のAPIサーバーにつなぐ](#手元のapiサーバーにつなぐ) |
| `is missing in startApp({ writes })` | `defineWrite` で作ったものを `startApp` の `writes` に渡したか |
| 「ビルド時に読むので」というビルドエラー | `defineScreen` の `route` や `options` を、リテラルか同じファイルの定数で書く |
| Webを更新しても端末で変わらない | `minShellVersion` がアプリに入っているSDKの版より新しくないか |

## 公開前に試す

このリポジトリを `sdk` に置いた場合の例です。

**Web**: コマンドを `mnwui-tools` に入れ、新しいアプリを作ります。

```sh
(cd sdk && npm ci && node tools/pack-npm.mjs)             # sdk/.release/npm/*.tgz
mkdir mnwui-tools && (cd mnwui-tools && npm init -y && npm install ../sdk/.release/npm/*.tgz)
mnwui-tools/node_modules/.bin/mnwui new my-app
cd my-app/web && npm install ../../sdk/.release/npm/*.tgz
npm run dev
```

既存のアプリには、そのフォルダで `../mnwui-tools/node_modules/.bin/mnwui add` を実行します。できた `mobile/web` でも、`npm install` に同じ `*.tgz` を渡します。`*.tgz` を付けない `npm install` は404で止まります。

**Android**: `my-app/web` で `npm run build` を済ませてから、`my-app` の隣で実行します。

```sh
(cd sdk/android && ./gradlew publishAllPublicationsToLocalRepository)        # sdk/android/build/maven
cd my-app/android && ./gradlew -I ../../sdk/tools/local-maven.init.gradle.kts \
  -PlocalMaven="$(cd ../../sdk/android/build/maven && pwd)" installDebug
```

**iOS**: 版のタグが付くまで、`ios/project.yml` の `from: 0.1.0` を `branch: main` に変えてから `xcodegen` を実行します。Xcodeのパッケージ追加画面で入れるときも、ブランチ `main` を選びます。

## 次に読むもの

- [提出前チェックリスト](store-review.md): App StoreとGoogle Playに出す前に確かめること
- [対応表](compatibility.md): 使えるライブラリと、動かない機能の代わり
- [テストの書き方](testing.md): 画面を1つずつ、または続けて試す
- [多言語と右から左の表示](guides/languages.md): 翻訳、言語の切り替え、日付と数
- [公開API](public-api.md): フック、部品、`Shell` と `ShellConfiguration` の一覧
- [アプリ独自のネイティブ機能](native-modules.md): SDKにない機能をSwiftとKotlinで足す
- [Webバンドルの更新を配る](updates.md): 審査を待たずに画面を直す
- [公開の手順](releasing.md): SDK自体の版を出す人向け
