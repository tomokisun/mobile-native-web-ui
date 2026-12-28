# mobile-native-web-ui

画面遷移とクロームはネイティブ(Swift / Kotlin)、1画面の中身だけをReactで描くWebViewアプリ基盤。

- [ガイドの目次](docs/guides/README.md)
- [導入ガイド](docs/getting-started.md)
- [対応表](docs/compatibility.md)
- [提出前チェックリスト](docs/store-review.md)
- [テストの書き方](docs/testing.md)
- [公開API](docs/public-api.md)
- [Webバンドルの更新を配る](docs/updates.md)
- [運用ガイド](docs/monitoring.md)
- [公開の手順](docs/releasing.md)
- [アーキテクチャ設計](docs/architecture.md)
- [Phase 0 PoC計画](docs/phase0-poc-plan.md)
- [デモアプリの試し方](demo/README.md)

## ドキュメントサイト

`docs/` の文章と `site/samples` の見本から、検索と動く見本の付いたHTMLを作ります。

```sh
npm ci && cd site && npm ci && npm run build   # site/dist/index.html
npx vite preview --outDir dist
```

ガイドを足すときは `docs/guides/` に置き、`tools/docs.mjs` の `SITE` に書きます。`site/samples/src/` へのリンクだけの段落は、サイトでは動く見本になります。
