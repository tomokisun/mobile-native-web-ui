# 多言語と右から左の表示

アプリが対応する言語を宣言すると、シェルが端末の設定から1つ選び、画面、ナビバー、タブ、ダイアログ、日付の書式をその言語にそろえます。アラビア語やヘブライ語では、画面全体が左右反転します。

宣言しなければ、ページの言語と向きには触りません。シェルが自分で出す文言だけが端末の言語になります。

## 言語を宣言する

Viteプラグインの `locales` に、言語ごとの翻訳を書きます。翻訳の見出しは、`defineScreen` と `tabs` に書いたタイトルそのものです。

```ts
mnwui({
  tabs: [{ id: 'home', title: 'ホーム', url: '/', systemIcon: 'house' }],
  locales: {
    ja: {},                                          // タイトルを書いた言語
    en: { ホーム: 'Home', 設定: 'Settings' },
    ar: { ホーム: 'الرئيسية', 設定: 'الإعدادات' },
  },
})
```

- 訳すのは、タブと画面のタイトル、`backTitle`、ナビバーのボタンの `title` と `accessibilityLabel`、そのメニューの項目です。訳がないものは元のまま出て、ビルドのときに一覧で警告します。
- 端末の言語がどれにも当たらなければ、先頭の言語になります。
- 言語は `en`、`pt-BR`、`zh-Hant` のように書きます。`zh-TW` の端末は `zh-Hant` を、`pt-PT` の端末は `pt` がなければ `pt-BR` を使います。

## 画面の中身を訳す

翻訳ライブラリはどれでも使えます。言語は `useLocale()` から渡します。画面の外では `shell().language?.locale` で読めます。

```tsx
import i18next from 'i18next';
import { shell } from '@mnwui/react';

void i18next.init({ lng: shell().language?.locale, fallbackLng: 'ja', resources });
```

ブラウザで開いたときは `startApp` の中で言語が決まるので、`wrapper` に渡すコンポーネントの中で `useLocale()` を使うと、どちらでも動きます。

| `useLocale()` | 中身 |
|---|---|
| `locale` | いまの言語。`locales` のどれか |
| `direction` | `ltr` か `rtl` |
| `formatLocale` | 端末の地域と12・24時間制を足したもの。`Intl` に渡す |
| `locales` | アプリが対応する言語 |
| `chosen` | アプリの中で選んだ言語。端末に合わせている間は `undefined` |
| `setLocale(locale)` | 言語を変える。引数を省くと端末に合わせる |

## アプリの中で言語を変える

`setLocale('ar')` を呼ぶと、開いている画面をすべて新しい言語で描き直します。画面の並び、スクロール位置、入力中の値、`useScreenState` と `useAppState` の値は残ります。サーバーから取ったデータは、端末に保存した分も含めて、前の言語のものかもしれないので取り直します。

選んだ言語は次の起動でも使い、OSの設定画面にある「アプリの言語」とも同じ値です。OSの設定画面に言語を並べるには、iOSは `Info.plist` の `CFBundleLocalizations`、Androidは `android:localeConfig` に対応言語を書きます。

ネイティブから変えるときは `shell.setLocale("ar")` を呼びます。

## 日付と数

`format` は、アプリの言語と、端末の地域と12・24時間制で書きます。

```tsx
format.date(order.at, { dateStyle: 'medium', timeStyle: 'short' }); // 2026/12/26 14:30
format.number(1980, { style: 'currency', currency: 'JPY' });        // ￥1,980
format.relativeTime(message.at);                                    // 5 分前
```

## 右から左の表示

言語がアラビア語、ヘブライ語、ペルシア語、ウルドゥー語などのとき、`<html>` に `dir="rtl"` が付きます。ナビバー、タブ、画面が入ってくる向き、スワイプで戻る端、UIキットの部品も反転します。

アプリのCSSは、左右の代わりに行の始まりと終わりで書くと、そのまま反転します。

| 書き方 | 代わり |
|---|---|
| `margin-left` `padding-right` | `margin-inline-start` `padding-inline-end` |
| `left: 0` | `inset-inline-start: 0` |
| `text-align: left` | `text-align: start` |

矢印のように向きのある絵は `[dir='rtl'] .arrow { transform: scaleX(-1); }` で反転させます。

Androidでは `<application>` に `android:supportsRtl="true"` が必要です。ないとネイティブの部分が反転せず、ログに警告が出ます。

## シェルの文言

エラー画面、再試行、キャンセル、閉じる、戻るなど、シェルが自分で出す文言は22言語分あります。英語、アラビア語、イタリア語、インドネシア語、ウクライナ語、オランダ語、韓国語、スペイン語、タイ語、中国語(簡体字と繁体字)、ドイツ語、トルコ語、日本語、ヒンディー語、フランス語、ベトナム語、ヘブライ語、ペルシア語、ポーランド語、ポルトガル語、ロシア語です。ほかの言語では英語になります。

変えるときや、言語を足すときは次のようにします。

```swift
configuration.strings = { locale in
    var strings = ShellStrings.standard(for: locale)
    if locale == "ja" { strings.retry = "もう一度読み込む" }
    return strings
}
```

Androidは、`res/values-ja/strings.xml` などに同じ名前の文字列リソース(`mnwui_retry` など)を置くと、そちらが使われます。

## ネイティブの画面

`nativeScreens` で作る画面は、iOSでは `context.shell.language` を見て文言を選びます。言語を変えたとき、開いているネイティブの画面は描き直しません。Androidでは `context.shell.context` からリソースとダイアログを作ると、選んだ言語になります。

iOSの写真の選択画面のように、OSが出す画面の文言は `CFBundleLocalizations` に書いた言語から選ばれ、アプリを次に起動したときに変わります。

## ブラウザで試す

`npx vite` で開いた画面でも、ブラウザの言語と `setLocale` に合わせて同じように動きます。
