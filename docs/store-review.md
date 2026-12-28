# 提出前チェックリスト

このSDKで作ったアプリを、App StoreとGoogle Playに出す前に確かめることをまとめます。規約は2026-12-26に公式のページで確かめました。出す直前に、リンク先で変わっていないかを見てください。

## 設定を点検する

アプリのフォルダで実行します。アップロードや審査で断られる設定を見つけます。

```sh
npx @mnwui/cli store
```

見つけるのは次のものです。

- アプリのID、アイコン、ログイン、署名の鍵、用途の説明文が、ひな形のまま残っている
- iOSで、カメラと位置情報の用途の説明文がない。iPadの画面の向きが足りない
- Androidで、`targetSdk` が36より低い。使っている機能の権限がない。申告の要る権限がある

ここから下は、コードを見ても分からないので人が確かめます。

## 両方のストア

- [ ] アプリでしかできないことが、最初の版から入っている。プッシュ通知、オフライン表示、カメラ、共有シート、生体認証など
- [ ] 機内モードで起動しても画面が出る
- [ ] 仮の文章、空の画面、つながらないリンクが残っていない
- [ ] 審査の担当者が使えるログイン情報を用意し、審査の間はサーバーを動かしておく
- [ ] プライバシーポリシーのURLを、ストアの掲載情報とアプリの中の両方に置いた
- [ ] アカウントを作れるアプリでは、アプリの中から削除できる
- [ ] デジタルの商品や機能は、ストアの課金で売っている。使える例外は国ごとに違う
- [ ] 権限は、その機能を使う直前に求めている。断っても、ほかの機能は使える

## App Store

- [ ] Xcode 26以降でビルドした([必須要件](https://developer.apple.com/news/upcoming-requirements/))
- [ ] 用途の説明文に、何のために使うかを具体的に書いた
- [ ] 他社のログインを使うなら、Appleでサインインなど、[4.8](https://developer.apple.com/app-store/review/guidelines/#login-services)の条件を満たす方法も並べた
- [ ] App Store Connectの「アプリのプライバシー」に、自分のサーバー、`telemetry`、入れているほかのSDKが集めるデータを書いた
- [ ] 年齢制限の質問に答えた
- [ ] EUで配るなら、トレーダーの情報を登録した
- [ ] iPhoneとiPadの両方で動かした。iPhone専用のアプリも、iPadの互換モードで動く必要がある
- [ ] 審査メモに、新しい機能と確かめ方を具体的に書いた。「不具合の修正」だけでは断られる

### 用途の説明文

カメラと位置情報の説明文は、使わないアプリにも要ります。SDKの中にその機能のコードがあり、Appleはコードの有無で判定するためです([Appleの説明](https://developer.apple.com/documentation/uikit/requesting-access-to-protected-resources))。使わない場合も、呼ばれたときに何をするかを書きます。

説明文がない機能を画面から呼ぶと、SDKは `unavailable` のエラーを返します。

`MNWUIOrganizer` の連絡先とカレンダーは、OSの画面を使うので利用者に許可を求めません。アップロードのあとに説明文を求めるメール(ITMS-90683)が届いたら、メールにあるキーを `Info.plist` に足して出し直します。

### プッシュ通知を使わないとき

SDKにはプッシュ通知の登録のコードがあります。使わないアプリを出すと、通知の権限がないという注意のメール(ITMS-90078)が届くことがありますが、提出は止まりません。

### プライバシーマニフェスト

SDKには `PrivacyInfo.xcprivacy` が入っています。SDKは追跡をしません。理由の申告が要るAPIのうち使うのは `UserDefaults` だけで、アプリの中で選んだ言語を残すためです(理由 `CA92.1`)。データを送るのは、アプリが[`telemetry`](#telemetry-を使うとき)を設定したときだけです。アプリ自身のコードで `UserDefaults` などを使うときは、アプリ側にも[マニフェスト](https://developer.apple.com/documentation/bundleresources/privacy-manifest-files)を置きます。

### telemetry を使うとき

[`telemetry`](monitoring.md) を設定すると、速さとエラーの集計がアプリの決めたサーバーに届きます。サーバーに残すなら、次の種類を申告します。

| 届くもの | App Storeの「アプリのプライバシー」 | Google Playのデータセーフティ |
|---|---|---|
| 起動、遷移、描画の時間 | パフォーマンスデータ | 診断 |
| JavaScriptのエラー、WebViewの終了 | クラッシュデータ | クラッシュログ |
| メモリ警告、更新の結果、`marks` | その他の診断データ | 診断 |

SDKは利用者や端末を見分けるIDを付けません。`attributes` にIDを足したり、サーバーでIPアドレスを残したりするなら、その分も申告し、App Storeでは「ユーザに関連付けられる」と答えます。iOSでは、同じ種類をアプリ側のマニフェストの `NSPrivacyCollectedDataTypes` にも書きます。

### 暗号の申告

SDKが使う暗号は、HTTPS、キーチェーン、更新の署名の検証だけです。ひな形は `ITSAppUsesNonExemptEncryption` を `false` にしています。アプリが独自の暗号を使うなら見直します。

### 審査メモの例

```text
画面の移動、タブ、シート、共有、カメラ、生体認証はSwiftで作っています。
画面の中身はアプリに同梱したHTMLとJavaScriptで描き、Webサイトは開きません。オフラインでも起動します。

この版の新しい機能
- 商品のレビューに写真を付けられます。商品 > レビューを書く > 写真 で確かめられます。

ログイン: review@example.com / ********
```

## Google Play

- [ ] `./gradlew bundleRelease` で作ったAABを、自分のアップロード鍵で署名した
- [ ] `targetSdk` が36以上([要件](https://support.google.com/googleplay/android-developer/answer/11926878))
- [ ] データセーフティに、自分のサーバー、`telemetry`、入れているほかのSDKが集めるデータを書いた。自社の画面を描くWebViewが集めるデータも[対象](https://support.google.com/googleplay/android-developer/answer/10787469)
- [ ] アカウントを作れるアプリでは、アプリを入れずに削除を頼めるWebページも用意した([要件](https://support.google.com/googleplay/android-developer/answer/13327111))
- [ ] 2023-11-13より後に作った個人の開発者アカウントでは、12人以上が14日続けて参加するクローズドテストを終えた([要件](https://support.google.com/googleplay/android-developer/answer/14151465))
- [ ] ネイティブのライブラリ(`.so`)を足したなら、16KBのページサイズに対応している。2027-02-01からは、対応していない更新を出せない([要件](https://developer.android.com/guide/practices/page-sizes))

SDKの本体は `.so` を含みません。データを送るのは、[`telemetry`](#telemetry-を使うとき)を設定したときだけです。本体が足す権限は `INTERNET`、`ACCESS_NETWORK_STATE`、`USE_BIOMETRIC` で、どれも利用者に許可を求めません。

### Googleの部品を使うとき

次の2つは、中で使うGoogleの部品がデータを集めます。足したアプリでは、データセーフティにその分も書きます。

| 足すもの | 集めるデータ | Googleの説明 |
|---|---|---|
| `mnwui-fcm` | アプリの版、FirebaseのインストールID | [Firebase](https://firebase.google.com/docs/android/play-data-disclosure) |
| `mnwui-scanner` | 端末の機種とOSの版、アプリの名前と版、処理の速さ、エラー | [ML Kit](https://developers.google.com/ml-kit/android-data-disclosure) |

`mnwui-fcm` は、通知を出す権限 `POST_NOTIFICATIONS` も足します。

## Webバンドルの更新で配れるもの

[Webバンドルの更新](updates.md)は、審査を通らずに端末へ届きます。配ってよいのは、審査に出した版と同じ機能の範囲だけです。

どの変更をどちらで出すかは、[更新の手順の表](updates.md#配ってよいもの)にあります。

Appleの規約は、この分け方の根拠になる条文を3つ持っています。

| 条文 | 内容 |
|---|---|
| [2.5.2](https://developer.apple.com/app-store/review/guidelines/#software-requirements) | 機能を足したり変えたりするコードをダウンロードしてはいけない |
| [2.5.19](https://developer.apple.com/app-store/review/guidelines/#software-requirements) | 隠した機能、眠らせた機能、説明のない機能を入れてはいけない。Appleは、審査に出した版にない機能を承認のあとで足すことを[違反の例](https://developer.apple.com/news/?id=vvzx6cul)に挙げている。アプリの削除と、開発者登録の取り消しの対象になる |
| [契約 3.3.1(B)(C)](https://developer.apple.com/support/terms/apple-developer-program-license-agreement/) | JavaScriptなどのダウンロードは、宣伝している目的と合わない機能を足さず、OSの安全の仕組みを避けず、ほかのアプリの店にならない場合だけ認める。Appleの承認なしに、App Storeの外から機能を足したり有効にしたりしてはいけない |

Google Playは、実行コードのダウンロードを禁じていますが、WebViewの中のJavaScriptは[対象外](https://support.google.com/googleplay/android-developer/answer/16559646)です。ただし、配ったコードがほかの規約に反してはいけません。

サーバー側のフラグで機能を出し分けるときも同じです。審査のときに見えなかった機能を、あとから見せないでください。

## 断られやすい理由

| 規約 | 断られるアプリ | このSDKでの備え |
|---|---|---|
| Apple [4.2](https://developer.apple.com/app-store/review/guidelines/#minimum-functionality) | Webサイトを包み直しただけ | 画面をアプリに同梱し、移動とバーをネイティブで描く。OSの機能を最初の版から使う |
| Apple [4.2.6](https://developer.apple.com/app-store/review/guidelines/#minimum-functionality) | ひな形やアプリ生成サービスで作り、中身の持ち主ではない人が出す | 受託の場合は、依頼主の開発者アカウントから出す |
| Apple [4.3](https://developer.apple.com/app-store/review/guidelines/#spam) | 同じアプリをIDだけ変えて並べる。すでにあるものと見分けがつかない | 地域や店舗の違いは、1つのアプリの中で切り替える |
| Apple [2.5.1](https://developer.apple.com/app-store/review/guidelines/#software-requirements) | 非公開のAPIを使う | リリースビルドに入っていないことをCIで確かめている |
| Apple [4.7](https://developer.apple.com/app-store/review/guidelines/#4.7) | 他社のミニアプリに、許可なくネイティブの機能を渡す | ブリッジは同梱した自社の画面だけに開く。外部のページはアプリ内ブラウザで開く |
| Google Play [スパム](https://support.google.com/googleplay/android-developer/answer/9899034) | 持ち主の許可なくWebサイトをWebViewで見せる。アフィリエイトが主な目的 | 自社の画面だけを同梱する |
| Google Play [デバイスとネットワークの不正使用](https://support.google.com/googleplay/android-developer/answer/16559646) | JavaScriptからネイティブを呼べるWebViewで、信頼できないページを開く | ブリッジは自分のオリジンにだけ付く |
