# 運用ガイド

公開したアプリの速さとエラーを追う方法です。`telemetry` を設定すると、SDKが端末の中で数を集計し、60秒ごとと、アプリが裏に回るときに送ります。設定しなければ何も送りません。開発サーバーにつないでいるときも送りません。

## 設定する

`OtlpExporter` は、多くの監視サービスが受け取れる[OpenTelemetryの形式](https://opentelemetry.io/docs/specs/otlp/)(OTLP/HTTPのJSON)で送ります。

```swift
var telemetry = TelemetryConfiguration(send: OtlpExporter(endpoint: URL(string: "https://telemetry.example.com")!).send)
telemetry.attributes = ["deployment.environment.name": "production"]
configuration.telemetry = telemetry
```

```kotlin
ShellConfiguration(
    telemetry = TelemetryConfiguration(
        send = OtlpExporter("https://telemetry.example.com")::send,
        attributes = mapOf("deployment.environment.name" to "production"),
    ),
)
```

| 設定 | 既定値 | 役割 |
|---|---|---|
| `send` | 必須 | 集計した `TelemetryReport` を届ける関数 |
| `attributes` | 空 | すべての報告に付ける値 |
| `interval`(Androidは `intervalMs`) | 60秒 | 送る間隔 |
| `marks` | 空 | 集計に入れる `mark()` の名前 |
| `includeErrorMessages` | `false` | JavaScriptのエラーの文面を送る |

送れなかった報告は10件までメモリに残し、次の機会に送り直します。アプリが終了すると失われます。

## 手元で見る

契約や登録をせずに試せる受信サーバーが[examples/monitoring](../examples/monitoring)にあります。Node.js 22.18以降だけで動きます。

```sh
node examples/monitoring/server.mjs   # http://localhost:4318
```

送り先は、iOSシミュレータでは `http://localhost:4318`、Androidエミュレータでは `http://10.0.2.2:4318` にします。[examples/starter](../examples/starter)のデバッグビルドは、どちらにもHTTPでつながります。受け取ったものはメモリにだけ置くので、本番には使えません。

## 監視サービスにつなぐ

アプリに入れた鍵は取り出せます。監視サービスの鍵はアプリに書かず、[OpenTelemetry Collector](https://opentelemetry.io/docs/collector/)のような中継サーバーに持たせてください。設定の見本は[collector.yaml](../examples/monitoring/collector.yaml)です。中継サーバーにはHTTPSと流量の制限も要ります。

| サービス | 2026年12月時点の対応 |
|---|---|
| [Datadog](https://docs.datadoghq.com/opentelemetry/setup/otlp_ingest/metrics/) | 差分で送るメトリクスをそのまま受け取る |
| [New Relic](https://docs.newrelic.com/docs/opentelemetry/best-practices/opentelemetry-otlp/) | 差分で送る形を推奨している |
| [Grafana Cloud](https://grafana.com/docs/grafana-cloud/send-data/otlp/otlp-format-considerations/)、Prometheus | Collectorの `deltatocumulative` で累計に直す |
| [Sentry](https://docs.sentry.io/concepts/otlp/) | ログ(エラー)だけ。メトリクスは別のサービスへ送る |

サービスのSDKがすでにアプリに入っているなら、`send` の中でそれを呼びます。

```kotlin
TelemetryConfiguration(send = { report ->
    report.errors.forEach { myMonitoring.log("${it.type} ${it.route} ×${it.count}\n${it.stack.joinToString("\n")}") }
})
```

`send` が例外を投げると、その報告は後で送り直されます。送り直しても無駄なときは、iOSは `UndeliverableReport`、Androidは `UndeliverableReportException` を投げると捨てられます。

## 届く項目

名前が `duration` で終わるものはミリ秒のヒストグラム、ほかは回数です。どちらも前の報告からの差分なので、全端末の分を足せば全体の値になります。

| 名前 | 属性 | 意味 |
|---|---|---|
| `mnwui.launch.duration` | `ok` | 起動から最初の画面まで |
| `mnwui.push.duration` | `route` `presentation` `via` `spare_hit` `start` | 画面を開く操作から遷移が始まるまで。`start` が `tap` ならタップから、`app` ならシェルが受け取ってから |
| `mnwui.screen.render.duration` | `route` `spare_hit` `restored` | 画面を描き終えるまで |
| `mnwui.runtime.error` | `route` `type` | JavaScriptで捕まえられなかったエラー |
| `mnwui.screen.failed` | `route` `reason` | エラー画面を出した |
| `mnwui.screen.recovered` | `route` `visible` | WebViewのプロセスが終了し、画面を作り直した |
| `mnwui.webview.terminated` | なし | プロセスの終了で止まったWebViewの数。予備を含む |
| `mnwui.webview.load_failed` | なし | ページを読めなかった |
| `mnwui.memory_warning` | なし | メモリ警告 |
| `mnwui.update.check` | `result` `reason` | 更新を確かめた。`result` が `error` なら失敗 |
| `mnwui.update.reverted` | なし | 起動できない版を捨てて前の版に戻った |
| `mnwui.mark` `mnwui.mark.duration` | `mark` | `marks` に入れた `mark()`。`mark('search.done', { ms: 310 })` のように `ms` があれば時間として集計する |

エラーはログとしても届き、`exception.type`、`exception.stacktrace`、`route`、`count` が付きます。同じ場所のエラーは1件にまとまります。値の意味は[計測イベント](public-api.md#計測イベント)と同じです。

すべての報告に、`service.name`(アプリのID)、`service.version`、`os.name`、`os.version`、`mnwui.bundle.version`、`mnwui.shell.version` が付きます。

## 見張る値

目安は出発点です。最初の数週間の値を見て、自分のアプリに合わせて直してください。

| 知りたいこと | 計算 | 目安 |
|---|---|---|
| 遷移が速いか | `push.duration` の95% | 150msを超える画面を調べる。`via` が `timeout` なら、loaderの待ち時間を疑う |
| 予備が足りているか | `push.duration` のうち `spare_hit` が `true` の割合 | 90%を切ったら、`spareCount` かメモリ警告の数を見る |
| WebViewが落ちていないか | `screen.recovered` の `visible` が `true` の数 ÷ `launch.duration` の数 | 1%を超えたら、`route` ごとに画面のメモリを調べる |
| 新しい版でエラーが増えていないか | `runtime.error` ÷ `launch.duration` の数を `mnwui.bundle.version` で比べる | 前の版の2倍なら `mnwui-release rollback` |
| 更新が届いているか | `update.check` のうち `result` が `error` の割合 | `network` 以外が出たら配信元を調べる。`untrusted` は署名の鍵の間違いか改ざん |
| 起動できない版を配っていないか | `update.reverted` | 1件でも出たら、その版の配信を止める |

Androidでは、すべてのWebViewが1つのプロセスを使います。1回の終了で `webview.terminated` がWebViewの数だけ増えるので、利用者への影響は `visible` が `true` の `screen.recovered` で見ます。

## エラーを元のコードに戻す

スタックは圧縮後の位置で届きます。ソースマップを作り、アプリに入れずに版ごとに保管します。

```ts
// vite.config.ts
export default { build: { sourcemap: 'hidden' } };
```

```sh
npx vite build
mkdir -p maps/1.5.0 && mv dist/assets/*.map maps/1.5.0/     # dist には残さない
node examples/monitoring/symbolicate.mjs maps/1.5.0 < stack.txt
```

## 送らないもの

集計に入れる項目は、名前で決めたものだけです。次のものは入りません。

- 開いたURL。代わりに `/items/:id` のようなルートの型を送る
- 端末や利用者を見分けるID、機種名、位置
- `mark()` の名前と中身。`marks` に入れた名前と、数値の `ms` だけを送る
- エラーの文面。利用者が入力した文字や画面の内容が混ざることがあるため、`includeErrorMessages` を有効にしたときだけ送る
- スタックのうち、関数名、ファイル名、行、桁以外の文字

どのサーバーに送っても、相手には端末のIPアドレスが見えます。中継サーバーで記録しないようにしてください。`attributes` と `includeErrorMessages` で足した内容は、アプリの責任で扱います。App StoreのプライバシーラベルとGoogle Playのデータセーフティでは、クラッシュデータとパフォーマンスデータの収集にあたるかを確かめて申告してください。利用者が拒否できるようにするなら、拒否した人のアプリでは `telemetry` を設定しません。
