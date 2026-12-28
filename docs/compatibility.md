# 対応表

Reactのコードのうち、画面の中で動くものと動かないものの一覧です。「CIで確認」の列にあるテストは、画面と同じ条件(どの画面も `/` で起動し、描く内容を後から渡される)のChromiumで動かしています。iOSとAndroidの実際のWebViewで1つずつ確かめたものではありません。

## 前提

| 対象 | 対応 |
|---|---|
| React | 18.3以上、19。元のWebアプリが18.0〜18.2に固定していても、`mobile/web` だけ18.3を使う |
| ビルド | Vite 8。既存のWebアプリはNext.jsやwebpackのままでよく、`mobile/web` だけがVite 8を使う |
| 描画 | ブラウザで描くコンポーネント |

## 既存のアプリ

`mnwui add` で `mobile/` を足し、通しで動かしています。

| 元のアプリ | CIで確認した組み合わせ |
|---|---|
| Vite | React 18、TanStack Query、Zustand、React Router 6、Tailwind CSS 4、`@/` の別名、`.env` |
| Create React App | React Routerのデータルーター、Tailwind CSS 3、`.js` の中のJSX、`REACT_APP_` の環境変数 |
| 古い構成 | React 18.2、React Router 5、部品の外で使う `history`、`index.html` の `<script>` と `<style>` |
| Next.js | `'use client'` のページ、`params` と `searchParams`、layoutのProvider、`NEXT_PUBLIC_` の環境変数。`next/font`。Pages Routerは、`getServerSideProps` の値を受け取らないページと `getLayout` |

## ルーター

| ライブラリ | 使い方 | CIで確認 |
|---|---|---|
| React Router 6、8 | [`routerAdapter()`](public-api.md#ルーターとストアの橋渡し)をViteの設定に足す | リンク、入れ子のルート、`<Navigate>`、loader、action、リダイレクト |
| React Router 7 | 同上 | 手元で一度だけ確認 |
| React Router 5 | 同上 | リンク、`<Redirect>`、部品の外からの `history.push` |
| TanStack Router 1 | 同上 | リンク、`beforeLoad` のリダイレクト |
| wouter 3 | `<ScreenRouter>` で囲む | リンク、検索条件 |
| `next/link` `next/navigation` `next/router` `next/image` `next/dynamic` `next/head` | `nextAdapter()` を使う | クライアントのコンポーネント |

履歴はネイティブが持ち、1画面が履歴の1つになります。そのため「進む」と、2つ以上まとめて戻る操作はありません。共通のレイアウトは画面ごとに描かれるので、Webのヘッダーやタブバーは外します。

## 状態とデータ

画面ごとにWebViewが分かれるので、メモリの上の値は画面をまたぎません。

| ライブラリ | 1画面の中 | 画面をまたぐ |
|---|---|---|
| Context、`useState` | そのまま | `useAppState()` |
| Zustand、Redux Toolkit | そのまま | `shareStore()` |
| Jotai | そのまま | `atomWithStorage` と `sharedStorage()` |
| TanStack Query 5 | そのまま | `shareQueries()`。SDKの `query()` で取ったデータは何もしなくてもそろう |
| SWR、Apollo Client | そのまま | 画面ごとに取得する |

## 見た目と部品

設定なしで動くことをCIで確認しています。印のないものはReact 18と19の両方です。

| 種類 | ライブラリ |
|---|---|
| CSS | CSS Modules、Sass、Tailwind CSS 3・4、vanilla-extract、styled-components、Emotion |
| 部品 | MUI、Radix UI、Headless UI、Chakra UI、Ant Design、Mantine 9(React 19のみ)、vaul、sonner、lucide |
| フォーム | React Hook Form、Zod |
| 動きと図 | Motion、Recharts |
| その他 | TanStack Virtual、i18next、date-fns |

ほかのライブラリも、ブラウザで動くだけのものなら基本的に使えます。次の節の機能に頼るものは動きません。

## ブラウザの機能

次のものは、コードを変えずにOSの画面で動きます。

| 書き方 | アプリでの動き |
|---|---|
| `alert()` `confirm()` `prompt()` | OSのダイアログ |
| `<input type="file">` | OSの選択画面 |
| `navigator.mediaDevices.getUserMedia()` | OSの許可を求めてから使う。`Info.plist` の説明と `AndroidManifest.xml` の権限が要る |
| 普通の `<a href="/items/1">` | ルートに当たればネイティブの画面として開く |
| `window.open('/items/1')` `window.open('#/items/1')` | ルーターの橋渡しを使っていれば、ネイティブの画面として開く |

## 動かないものと代わり

`mnwui check` は、このうち「検出」に印のあるものを見つけます。

| 使えないもの | 代わり | 検出 |
|---|---|---|
| React Server Components、Server Actions、`getServerSideProps`、`next/headers` など | データをAPIから受け取る | ○ |
| React Nativeの部品 | `react-dom` の部品 | ○ |
| `location` で現在地を読む | `useRoute()` | ○ |
| `history` の操作 | `useNavigation()` | ○ |
| Cookie | ログインは `authFetch()`、保存は `useNative().storage` | ○ |
| Service Worker、Webの通知 | 資産は同梱済み。通知の受信は `useNative().notifications` と `useScreenLifecycle()` | ○ |
| `sessionStorage` での画面間の受け渡し | `useAppState()` | ○ |
| `beforeunload` | `useScreenOptions({ onBack })` | ○ |
| 相対パスのAPI(`fetch('/api/…')`)、`location.origin` へのAPI | `connectApi()` で送り先を決める | ○ |
| `process.env` | `import.meta.env` | ○ |
| Next.jsのミドルウェア | リンクの行き先を、書き換えた後のURLにする | |
| `require()` | `import` | ○ |
