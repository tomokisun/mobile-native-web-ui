# iOS PoC シェル (Phase 0)

[Phase 0 PoC計画](../../docs/phase0-poc-plan.md) の計測用アプリです。UIKit + WKWebView。

## 動かし方

```sh
cd poc/web && npm ci && npm run build   # Webランタイムをビルド(アプリに同梱される)
cd ../ios && brew install xcodegen && xcodegen
open MNWUIPoC.xcodeproj
```

計測はRelease構成・デバッガ非接続で行います。右上のゲージメニューから Memory Lab、予備の枚数切替、CSV書き出しができます。CSVはファイルAppの「このiPhone内 › MNWUI PoC」にも残ります。

## 構成

| ファイル | 役割 |
|---|---|
| `Web/AssetSchemeHandler.swift` | 同梱Web資産を `mnwui://local/` で配信 |
| `Web/WebViewFactory.swift` | 品質チェックリストの既定値を入れたWKWebViewを生成 |
| `Web/Bridge.swift` | `WKScriptMessageHandlerWithReply` / `callAsyncJavaScript` のEnvelope RPC |
| `Shell/PooledWebView.swift` | ランタイム評価済みWebViewと計測時刻 |
| `Shell/SparePool.swift` | 予備WebViewの待機と補充(ウィンドウ背面に置いてrAFを止めない) |
| `Shell/ShellNavigator.swift` | ready待ちpush(既定150msでタイムアウト)と生存窓 |
| `Shell/ScreenViewController.swift` | 1ルート。休眠時はスナップショットと状態を保持し、復元する |
| `Metrics/Metrics.swift` | os_signpost とCSV出力、`phys_footprint` |
| `Lab/MemoryLabViewController.swift` | WebViewを増やしてメモリと上限枚数を測る |

WebContentプロセスのメモリはアプリから読めないため、Instruments の Activity Monitor で `com.apple.WebKit.WebContent` を記録します。
