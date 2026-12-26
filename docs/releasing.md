# 公開の手順

npm、Maven Central、SwiftPMに同じ版をまとめて出します。操作はGitHub Actionsの `Release` を手で動かすだけです。

## 公開前に決めること

`Release` は、下の3つがそろうまで最初の確認で止まります。まだ何も公開していません。

| 決めること | 候補 | 決まったあとの作業 |
|---|---|---|
| ライセンス | MIT、Apache-2.0 | `LICENSE` を置き、`package.json` の `license` と `android/gradle.properties` の `POM_LICENSE_NAME`、`POM_LICENSE_URL` を書く |
| パッケージ名 | npmは `@mnwui`、Mavenは `dev.mnwui` か `io.github.tomokisun` | Mavenは `GROUP` を変える。`dev.mnwui` には `mnwui.dev` ドメインの所有が要り、`io.github.tomokisun` はGitHubでCentralに登録すれば使える |
| 公開先のアカウント | npmとMaven Central | 下の表のシークレットを登録する |

リポジトリは公開されていますが、ライセンスがない間は、ほかの人はSDKを使えません。

| シークレット | 中身 |
|---|---|
| `NPM_TOKEN` | npmの `@mnwui` に公開できるトークン |
| `MAVEN_CENTRAL_USERNAME` `MAVEN_CENTRAL_PASSWORD` | Central Portalで作るユーザートークン |
| `SIGNING_KEY` `SIGNING_KEY_PASSWORD` | `gpg --export-secret-keys --armor` の出力とパスワード |

シークレットはリポジトリの環境 `release` に入れ、承認者を付けておくと、承認されるまで公開されません。最初の版を出したあとは、npmのTrusted Publishingに切り替えると `NPM_TOKEN` が要らなくなります。

## 版を出す

1. `node tools/version.mjs 0.2.0` で、全パッケージ、両OSのSDK、導入ガイドの版をそろえます。
2. PRにして `main` に入れます。`Distribution` が、リポジトリの外のアプリに3つの配布形式で組み込めることを確かめます。
3. Actionsの `Release` を `main` で動かします。同じ確認をもう一度通してから、Maven Central、npm、Gitのタグの順に出します。SwiftPMはタグを見るので、タグが最後です。

途中で失敗したら、同じ版で動かし直します。出し終えたものは飛ばします。

一度出した版の番号は使い直せません。直すときは次の版を出します。

## 版の付け方

- 1.0までは、互換性のない変更で2つ目の数字を、それ以外で3つ目の数字を上げます。
- 3つの配布物の版は常に同じです。Webとネイティブで版が違うアプリでは、`supports()` と `minShellVersion` で動きを分けます。
