# Phase 0 実機計測の手順

[Phase 0 PoC計画](phase0-poc-plan.md)のうち、シミュレータとエミュレータでは決められない項目(メモリ、タップ→push、ウォームアップ)を実機で測ります。1台あたり、準備を除いて約15分です。

## 共通の準備(初回だけ)

- Mac に Node 22 を入れる(`brew install node@22`)
- このリポジトリを clone する

## iPhone

**準備(初回だけ)**

1. Xcode 26 と XcodeGen を入れる(`brew install xcodegen`)
2. Xcode > Settings > Accounts で Apple ID を追加し、Team ID を控える(無料の Personal Team でよい)
3. iPhone をUSBでつなぎ、「このコンピュータを信頼」と、設定 > プライバシーとセキュリティ > デベロッパモード をオンにする
4. 自動ロックを「なし」にする(計測中に画面が消えると止まる)

**計測**

```sh
xcrun xctrace list devices          # iPhone の UDID を確認
poc/ios/scripts/measure-device.sh <Team ID> <UDID>
```

初回は iPhone 側で 設定 > 一般 > VPNとデバイス管理 から開発元を信頼する必要があります。その場合は信頼してからもう一度実行してください。

## Android

**準備(初回だけ)**

1. Android Studio を入れて、SDK を既定の場所に入れる(JDK 17 も同梱される)
2. 端末の 開発者向けオプション で USBデバッグ をオンにし、USBでつなぐ

**計測**

```sh
poc/android/scripts/measure-device.sh
```

## 結果の渡し方

終わると `poc/ios/results-ios.zip` と `poc/android/results-android.zip` ができます。zip をこのプロジェクトのスレッドに添付してください。集計と `docs/results/` へのまとめはこちらで行います。

## 測る端末

計画の「計測環境」のとおり、下位端末が判断の基準です。

| | 下位(必須) | 上位(あれば) |
|---|---|---|
| iOS | iPhone SE(第3世代)または iPhone 12 | 手元の最新 iPhone |
| Android | Pixel 6a 相当 | 手元の最新 Pixel |

## うまくいかないとき

| 症状 | 対処 |
|---|---|
| iOS のビルドで署名エラー | Xcode で一度 `poc/ios/MNWUIPoC.xcodeproj` を開き、Signing & Capabilities で Team を選んでから再実行 |
| `scenarios did not finish` | 画面ロックで止まった。自動ロックを切って再実行 |
| Android で `connect exactly one phone` | `adb devices` に端末が1台だけ `device` と出るようにする(エミュレータは閉じる) |
| どれでもないエラー | ターミナルの出力をそのままスレッドに貼ってください |
