# データの取得

`loader` でデータを取り、`useLoaderData()` で受け取ります。画面が動き出す前に取り始めるので、速いAPIなら読み込み中の表示を見せずに開けます。

[ニュースの見本](../../site/samples/src/screens/news.tsx) [記事](../../site/samples/src/screens/article.tsx) [データ](../../site/samples/src/news.ts)

## loaderで取る

<!-- site/samples/src/screens/news.tsx -->
```tsx
const loader = () => query(['news'], news.list);

export default defineScreen({
  route: '/news',
  options: { title: 'ニュース', pullToRefresh: true },
  loader,
  component: News,
});
```

`query()` の1つ目はキーです。同じキーのデータは全画面で共有され、別の画面で開いたときは取り直さずに使います。古いとみなすまでの時間は30秒で、`staleTime` で変えられます。

2つ以上取るときは、オブジェクトで返します。

```tsx
const loader = ({ params }: LoaderArgs) => ({
  item: query(['item', params.id], () => api.getItem(params.id)),
  reviews: query(['reviews', params.id], () => api.listReviews(params.id)),
});
```

## 遅いときの表示

`skeleton` を付けると、すぐに終わらない `loader` の間に表示します。省くとネイティブのスピナーが出ます。

<!-- site/samples/src/screens/article.tsx -->
```tsx
export default defineScreen({
  route: '/news/:id',
  options: { title: '記事' },
  loader,
  component: Article,
  skeleton: ArticleSkeleton,
});
```

## 書き込んで取り直す

<!-- site/samples/src/screens/article.tsx -->
```tsx
  const like = useMutation({
    mutationFn: () => news.like(params.id),
    onSuccess: () => invalidateQueries(['news']),
  });
```

`invalidateQueries(['news'])` は、`['news']` で始まるキーをすべて取り直します。見本で「いいね」を押して戻ると、一覧の数も変わっています。

通信がなくても書き込めるようにする方法は[圏外でも使えるようにする](offline.md)にあります。

## 引っ張って更新

`options` に `pullToRefresh: true` を付けると、`loader` のクエリを取り直します。ほかの処理をするときは `useScreenOptions()` の `onRefresh` に書きます。

## 認証の付いたAPIを呼ぶ

`authFetch()` は、ネイティブが持つアクセストークンを付けた `fetch` です。401が返ると、トークンを1回だけ取り直して送り直します。

```ts
export const getOrders = async () => {
  const response = await authFetch('https://api.example.com/orders');
  if (!response.ok) throw new Error(`orders: ${response.status}`);
  return response.json();
};
```

トークンを返す側は[ログイン](../getting-started.md#ログイン)、サーバー側は[APIサーバーの設定](../public-api.md#apiサーバーの設定)にあります。
