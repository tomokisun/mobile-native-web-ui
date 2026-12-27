# 圏外でも使えるようにする

画面のコードはアプリに入っているので、通信がなくても開きます。足りないのはサーバーのデータです。前に取ったデータを端末に残し、書き込みは通信が戻るまで預かっておけます。

## 取ったデータを端末に残す

`query()` に `offline: true` を付けます。

```tsx
const loader = ({ params }: LoaderArgs) =>
  query(['article', params.id], () => api.getArticle(params.id), { offline: true });
```

アプリを終了しても残り、次に開いたときは残したデータをすぐに表示して、裏で取り直します。取り直せなければ、表示はそのままです。

残したデータを読むのは `loader` の `query()` だけです。コンポーネントの中の `useQuery()` と `useInfiniteQuery()` は、起動し直すと残したデータを使いません。続きを読み込む一覧では、最初のページを `loader` で取って渡します。

```tsx
const loader = () => query(['articles', 'first'], () => api.listArticles(0), { offline: true });

const first = useLoaderData<typeof loader>();
const articles = useInfiniteQuery({
  queryKey: ['articles', 'all'],
  queryFn: ({ pageParam }) => api.listArticles(pageParam),
  initialData: { pages: [first], pageParams: [0] },
  initialDataUpdatedAt: 0,   // 表示したあとで取り直す
  initialPageParam: 0,
  getNextPageParam: (last) => last.next,
});
```

- 印を付けたクエリだけを残します。端末に残したくないデータには付けないでください。
- `invalidateQueries()` で古いとみなしたデータは、新しいデータを3秒待っても取れないときだけ表示します。
- 合わせて256件、20MBまでです。超えると、取ってから時間のたったものから消えます。
- Webバンドルを更新すると消えます。新しい画面が、前の形のデータを受け取らないようにするためです。

一度も取っていないデータの画面は、エラー画面になります。通信が戻ると自動で読み直します。

## 書き込みを預かって送る

コメントやいいねのような書き込みは `defineWrite()` で定義し、`startApp()` に渡します。

```ts
// src/writes.ts
export const addComment = defineWrite({
  name: 'addComment',
  send: (comment: { articleId: string; text: string }, { id, signal }) =>
    authFetch('https://api.example.com/comments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': id },
      body: JSON.stringify(comment),
      signal,
    }),
  onSent: (_, { articleId }) => invalidateQueries(['comments', articleId]),
});
```

```ts
// src/main.tsx
void startApp({ screens, bundleVersion, writes: [addComment] });
```

画面からは `send()` を呼びます。端末に保存した時点で終わるので、通信を待たずに次の操作へ進めます。

```tsx
await addComment.send({ articleId, text });
```

書いた順に1件ずつ送ります。送る前に画面を閉じても、アプリを終了しても、次に表示した画面が続きを送ります。アプリを開いていない間は送りません。

**サーバーは同じ `id` の書き込みを1回だけ処理してください。** 届いたあとで返事だけが失われると、同じ `id` でもう一度送るためです。

`signal` は必ず通信に渡してください。送っている間に利用者が替わると、この合図で止まり、前の人の書き込みが次の人のトークンで送られるのを防ぎます。

`send` の結果で、次の動きが決まります。

| 結果 | 動き |
|---|---|
| 成功 | `onSent` を呼び、次を送る |
| 通信エラー、30秒の時間切れ、401、408、425、429、5xx | 間隔を空けて送り直す。後ろの書き込みも待つ |
| それ以外の4xx、`WriteRefused` を投げた | 理由を付けて残し、次を送る |

状態コードは、返した `Response` か、投げたエラーの `status` か `response.status` から読みます。自分で判断するときは `throw new WriteRefused('理由')` と書きます。

## 送信待ちを表示する

`useWaitingWrites()` は、サーバーにまだ届いていない書き込みを古い順に返します。どの画面から書いたものも含みます。

```tsx
const waiting = useWaitingWrites(addComment).filter(({ params }) => params.articleId === articleId);

{waiting.map((write) => (
  <List.Row key={write.id} subtitle={write.error ?? '送信待ち'} onPress={write.error ? () => void write.retry() : undefined}>
    {write.params.text}
  </List.Row>
))}
```

`error` があるのは、サーバーが断った書き込みだけです。`retry()` で送り直し、`discard()` で捨てます。

## 接続状態を見る

```tsx
const online = useOnline();
```

`false` なら確実に圏外です。`true` でもサーバーに届くとは限らないので、ボタンを止める判断ではなく、案内の表示に使ってください。

## 利用者が替わったとき

ログアウトすると、残したデータと送信待ちの書き込みはすべて消えます。ログインしたときも、前と同じ人だと分からなければ消えます。

ログインの期限が切れて入り直した人の書き込みを残すには、`SessionProvider` に利用者のIDを足します。IDが同じなら送信待ちは残り、ログイン後に送ります。

```swift
var userID: String? { account?.id }   // ログアウト中はnil
```

```kotlin
override val userId: String? get() = account?.id   // ログアウト中はnull
```

IDはハッシュにして保存します。ネイティブ側だけでログインやログアウトをしたときは、必ず `shell.sessionChanged(loggedIn)` を呼んでください。

送信待ちが残ったままログアウトすると、その書き込みは失われます。先に `useWaitingWrites()` で確かめて、知らせてください。

保存先はアプリ専用の領域で、バックアップには入りません。
