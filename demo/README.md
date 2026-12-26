# デモアプリ

mainの最新版を、[リリース「demo」](https://github.com/tomokisun/mobile-native-web-ui/releases/tag/demo)に置いています。

## Android

端末で[mnwui-demo.apk](https://github.com/tomokisun/mobile-native-web-ui/releases/download/demo/mnwui-demo.apk)を開いてインストールします。Android 10以降で動きます。

## iOSシミュレータ

Xcodeの入ったMacで実行します。

```sh
curl -fsSL https://raw.githubusercontent.com/tomokisun/mobile-native-web-ui/main/demo/ios/try.sh | bash
```

## iPhoneの実機

Node.js 22、Xcode、[XcodeGen](https://github.com/yonaskolb/XcodeGen)が要ります。

```sh
git clone https://github.com/tomokisun/mobile-native-web-ui.git && cd mobile-native-web-ui
npm ci && npm run build -w @mnwui/demo-web
cd demo/ios && xcodegen && open MNWUIDemo.xcodeproj
```

XcodeのSigning & Capabilitiesで自分のTeamを選び、iPhoneを選んで実行します。
