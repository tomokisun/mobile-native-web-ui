# 画面はReact、動きはネイティブ

画面の中身だけをReactで書くと、遷移、ナビバー、シート、アラートはiOSとAndroidの本物の部品が受け持ちます。

[動かしてみる](../../site/samples/src/screens/memos.tsx) [詳細](../../site/samples/src/screens/memo.tsx) [追加](../../site/samples/src/screens/memo-new.tsx) [データ](../../site/samples/src/api.ts)

```sh
npx @mnwui/cli new my-app
```

まだnpmに公開していないので、いまは[公開前の手順](../getting-started.md#公開前に試す)でパッケージを用意してから実行します。

## はじめる

- [チュートリアル](tutorial.md): 上のメモアプリを最初から作る
- [導入ガイド](../getting-started.md): 自分のアプリに組み込む
- [対応表](../compatibility.md): 使っているライブラリが動くか確かめる

## 使い方

- [画面とナビバー](screens.md)
- [画面遷移](navigation.md)
- [データの取得](data.md)
- [ログイン](login.md)
- [圏外でも使えるようにする](offline.md)
- [状態の共有と保存](state.md)
- [ネイティブの機能](native.md)
- [部品](components.md)
- [アクセシビリティ](accessibility.md)
- [多言語と右から左の表示](languages.md)

## 配る

- [Webバンドルの更新](../updates.md)
- [公開後の性能とエラー](../monitoring.md)

## 調べる

- [公開API](../public-api.md): フック、部品、`Shell` と `ShellConfiguration` の一覧
