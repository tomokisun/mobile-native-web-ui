# Webバンドルの更新を配る

ストアの審査を通さずに、画面の修正を端末へ届ける手順です。最初の準備から、問題が出た版を戻すまでを順に説明します。

## 配ってよいもの

審査なしで配れるのは、審査に出した版の修正と調整だけです。Appleの規約は、機能を足したり変えたりするコードのダウンロードと、審査で説明していない機能を禁じています([2.5.2と2.5.19](https://developer.apple.com/app-store/review/guidelines/#software-requirements))。説明していない機能を隠して入れると、アプリの削除や開発者登録の取り消しの対象になります。

| この手順で配る | アプリ本体の更新で出す |
|---|---|
| 不具合の修正 | 新しい画面や機能 |
| 文言、色、並びの調整 | 課金や料金の変更 |
| 表示の速さの改善 | 審査のときに切ってあった機能を入れること |
| 記事や商品などの中身 | アプリの目的が変わる変更 |

根拠になる条文は[提出前チェックリスト](store-review.md#webバンドルの更新で配れるもの)にまとめています。迷う変更は、アプリ本体の更新で出します。段階配信は、修正を安全に広げるための仕組みです。審査で見せていない機能を少しずつ公開する目的には使えません。

## 1. 鍵を作る

```sh
npx mnwui-release keygen --key release-key.pem
```

表示された公開鍵をアプリに入れます。`release-key.pem` は秘密鍵です。CIのシークレット `MNWUI_RELEASE_KEY` に中身を登録し、リポジトリには入れません。なくすと、出荷済みのアプリに更新を届けられなくなるので、控えも安全な場所に置きます。

## 2. アプリに配信元を入れる

```swift
configuration.updates = UpdateConfiguration(url: URL(string: "https://cdn.example.com/app-1/release.json")!, publicKey: "MFkw…")
```

```kotlin
ShellConfiguration(updates = UpdateConfiguration(url = "https://cdn.example.com/app-1/release.json", publicKey = "MFkw…"))
```

本体の機能に合わせて配信を分けるときは、`app-1` のように本体の版ごとにURLを分けます。

## 3. 同梱した版を登録する

ストアに出すビルドと同じ `dist` を、一度 `publish` します。

```sh
npx mnwui-release publish dist --out cdn
```

端末は同じ中身だと分かるので、何もダウンロードしません。次の版からは、この版との差分だけを配れます。

## 4. 修正を配る

`vite.config.ts` の `bundleVersion` を上げてビルドし、まず一部の端末に配ります。

```sh
npm run build
npx mnwui-release publish dist --out cdn --rollout 0.1     # 10%の端末へ
npx mnwui-release status --out cdn                         # いま配っている版
npx mnwui-release rollout 1 --out cdn                      # 全端末へ
```

差分は、新しい順に3つの版との間に作ります。それより古い版を同梱したアプリがまだ使われているときは、`--from 1.0.0` を付けると、その版との差分も作ります。

端末は、最初の画面を出したあと裏でダウンロードし、次のコールドスタートで切り替えます。確認は既定で1時間に1回までです。

## 5. 配信先に置く

`cdn` は静的なファイルだけなので、どのホスティングにも置けます。**`release.json` を最後に送ります。** 先に送ると、まだないファイルを端末が取りに行きます。

| パス | 中身 | キャッシュ |
|---|---|---|
| `release.json` | 署名した版の一覧 | `no-cache` |
| `files/` | 圧縮したファイル | `max-age=31536000, immutable` |
| `deltas/` | 前の版との差分 | `max-age=31536000, immutable` |
| `history/` | 配ったことのある版。端末は読まない | |

次の `publish` は、前回までの `cdn` を使います。CIでは、配信先から取ってきてから実行します。S3の例です。

```sh
aws s3 sync s3://my-app-updates/app-1 cdn
npx mnwui-release publish dist --out cdn --rollout 0.1
aws s3 sync cdn s3://my-app-updates/app-1 --exclude release.json --cache-control "max-age=31536000, immutable"
aws s3 cp cdn/release.json s3://my-app-updates/app-1/release.json --cache-control no-cache
```

同時に2つ動かすと、片方の版が一覧から消えます。CIの設定で、配信のジョブは1つずつ動かします。配信先から取ってきた一覧は、自分の鍵の署名がなければCLIが止まります。

## 6. 問題が出たら戻す

```sh
npx mnwui-release rollback 1.0.0 --out cdn
```

配信先に送ると、端末は次の確認で前の版を取り、その次のコールドスタートで戻ります。`rollout 0` は新しく受け取る端末を止めるだけで、もう入れた端末は戻りません。

最初の画面を描けないまま2回起動に失敗した版は、配信元が何もしなくても端末が捨て、直前の版に戻ります。同じ中身は二度と入れません。直した版は、`bundleVersion` を上げて配ります。データの取得に失敗したときと、データを待つ間に閉じられたときは、失敗に数えません。

端末での結果は、`onMetric` の `update` で受け取れます。集計して送る方法は[運用ガイド](monitoring.md)にあります。

## 7. 鍵を替える

アプリは、中に入れた公開鍵の署名だけを信じます。そのため、古い鍵のアプリが残っている間は、両方の鍵で署名します。

1. 新しい鍵を作る。`npx mnwui-release keygen --key next-key.pem`
2. 配信済みの版に両方の署名を付け、配信先に送る。`npx mnwui-release resign --out cdn --key release-key.pem --key next-key.pem`
3. 新しい公開鍵を入れたアプリをストアに出す。
4. 古いアプリが十分に減るまで、`publish` などにも両方の鍵を渡す。`MNWUI_RELEASE_KEY` には、2つの鍵を続けて入れられる。
5. 古い鍵を外す。古いアプリは、その後の更新を受け取らず、手元の版で動き続ける。

秘密鍵が漏れたときは、配信先の書き込み権限をすぐに替えて、3までを急ぎます。漏れた鍵を信じるアプリは、本体を更新するまで守れません。鍵だけでなく配信先にも書き込めないと、偽の版は配れません。

## 手元で試す

静的なサーバーで `cdn` を開き、シミュレータのアプリの `url` を `http://localhost:8790/release.json` に向けます。Androidのエミュレータでは、先に `adb reverse tcp:8790 tcp:8790` を実行します。httpで読めるのは、ひな形ではAndroidのデバッグビルドと、iOSのローカルネットワークだけです。

```sh
npx serve cdn -l 8790
```

ここまでの流れは、CIの `Distribution` がiOSのシミュレータとAndroidのエミュレータで確かめています。中身は `tools/check-updates.mjs` にあります。
