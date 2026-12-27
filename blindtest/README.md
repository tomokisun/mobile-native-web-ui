# 盲検テスト

同じ画面をSDK(React)とネイティブの標準部品(SwiftUI、Compose)で作り、並べてどちらがネイティブかを当てます。[設計書](../docs/architecture.md)の「盲検テストの判別率」のためのものです。

ネイティブ版は標準部品に手を加えません。違いが見つかったら、直すのはSDKの側です。画面の文字やデータを変えるときは、`web`、`ios/App/Native.swift`、`android/.../Native.kt` をそろえます。

## 撮る

`inputs` と `display` は、店の画面で使わない部品を並べた画面です。Androidだけで撮り、当てる問題には入れません。

`Blind test Android` と `Blind test iOS` のワークフローが両方の版を同じ手順で操作して撮ります。macOSの枠が少ないため、iOSは `blindtest/ios` を変えたpushだけで動きます。SDKの変更を撮るときは `blindtest/ios/capture-for.txt` を書き換えます。画像はジョブのログにも入っています。

```sh
gh api repos/tomokisun/mobile-native-web-ui/actions/jobs/<id>/logs | python3 blindtest/from-log.py captures/ios
```

## 当てる

```sh
python3 blindtest/page/build.py out --ios captures/ios --android captures/android
npx vite preview --outDir out
```

順番と左右は毎回変わります。最後に正解数と、当てずっぽうでも起きる数かどうかが出ます。シミュレータとエミュレータの画像なので、120Hzの動きや触った感触は実機で確かめます。
