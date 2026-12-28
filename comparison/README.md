# 既存のアプリ基盤との比較

同じ内容の小さなアプリを4つの作り方で用意し、同じエミュレータで交互に動かして比べます。

| 名前 | 作り方 |
|---|---|
| `sdk` | このSDK(このリポジトリのソースからビルド) |
| `compose` | Kotlin + Jetpack Compose。ネイティブで書いたときの目安 |
| `react-native` | React Native + React Navigation(native-stack) |
| `ionic` | Capacitor + Ionic React |

画面は、30行のホーム、詳細、1,000行の一覧の3つです(`content/content.ts`)。長い一覧は、それぞれの公式ドキュメントが勧める部品で作っています。どのアプリもリリースビルドで、コードの圧縮を有効にし、端末上ですべてAOTコンパイルしてから測ります。

## 測り方

アプリの中には計測コードを入れません。`android/driver` が別のアプリとして動き、指の操作を注入し、画面に出たフレームをすべて受け取って、決まった色の帯が見えた時刻を読みます。どの作り方でも、利用者の目に見えた時点を同じ物差しで測れます。

| 項目 | 意味 |
|---|---|
| `launch.shown` | プロセスがない状態で起動を頼んでから、ホームが見えるまで |
| `firstTap.shown` | ホームが見えた瞬間にタップし、指を離してから詳細が見えるまで |
| `firstTap.sinceLaunch` | 同じ操作で、起動を頼んでから詳細が見えるまで。起動を縮めた分が次の画面の待ちに回っていないかを見る |
| `detail.shown` / `.settled` | 指を離してから詳細が見え始めるまで / 動きが止まるまで |
| `again.*` / `soon.*` | 前の画面が見えてから0.1秒後 / 0.4秒後に、もう一度タップしたとき |
| `*.missed` | 3秒待っても画面が変わらなかった操作の割合(%)。その回の時間は3,000 msとする |
| `long.shown` / `.filled` | 1,000行の一覧が見え始めるまで / 行が画面を埋めるまで |
| `back.*` / `scrolledBack.*` | 戻るキーを離してから、前の画面が見えるまで |
| `scroll.fps` / `.worstMs` | 指を離した後の0.7秒に出たフレームの数 / 最も長い間隔 |
| `scroll.blankPercent` | 続けて4回はじいたとき、行がまだ描かれていない部分の割合 |
| `memory.*` | アプリとWebViewの描画プロセスのPSS(MB)。`home` は起動3秒後、`used` は詳細を10回開いた後、`long` は長い一覧をスクロールした後 |
| `check.frameDelay` | フレームが計測アプリに届くまでの遅れ。小さければ計測が追いついている |

動きの長さ(`settled`)は各基盤の見た目の決まりで変わるので、速さの優劣としては読みません。エミュレータは画面をCPUで描くため、絶対値は実機と違います。

## 動かし方

`comparison/` を変えてpushすると Comparison ワークフローが動き、`report` ジョブに表が出ます。手元のエミュレータでは次のように動かします。

```sh
for app in gradle ionic react-native; do comparison/build.sh $app out; done
python3 comparison/run.py out 3 result.json
python3 comparison/sizes.py out > sizes.json
python3 comparison/report.py sizes.json result.json
```
