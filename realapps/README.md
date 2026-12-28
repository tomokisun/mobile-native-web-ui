# 実在のReactアプリでの確認

公開されているReactアプリに `mnwui add` を使い、アプリの画面として動くかを確かめます。アプリのコードはこのリポジトリに入れず、`apps.json` に書いたコミットを取得します。結果は[移植結果](../docs/results/2026-12-26-real-apps.md)にあります。

```sh
npm ci
realapps/prepare.sh /tmp/apps shadcn-admin atomic-crm          # 取得、mnwui add、手直し、ビルド
EDITS=0 realapps/prepare.sh /tmp/apps shadcn-admin             # 手直しなし
```

手直しは `edits/<アプリ>.mjs` にあります。開発キットを改善したら、不要になった手直しを消します。

Androidエミュレータでの操作は `android/run.mjs` にあり、CIの「Real apps」が実行します。同じCIが、残りの7本もビルドします。デバッグビルドのWebViewをDevToolsで読んで場所を調べ、`adb` で実際にタッチします。
