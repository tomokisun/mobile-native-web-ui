import { useState } from 'react';
import { defineScreen, Link, List, useLoaderData, useNative, useNavigation, useQueryClient, useScreenOptions, useScreenState, useStore } from '@mnwui/react';
import { api, type Item } from '../api';

export default defineScreen({
  route: '/items/:id',
  presentation: 'push',
  options: { title: '商品詳細' },
  loader: ({ params, query }) => query(['item', params.id], () => api.getItem(Number(params.id))),
  component: ItemDetail,
});

function ItemDetail() {
  const item = useLoaderData<Item>();
  const nav = useNavigation();
  const native = useNative();
  const queries = useQueryClient();
  const [cart, setCart] = useStore<number>('cart.count', 0);
  const [memo, setMemo] = useScreenState('memo', '');
  const [rating, setRating] = useState<number>();

  useScreenOptions({
    title: item.name,
    rightButtons: [{ id: 'share', title: '共有', systemIcon: 'square.and.arrow.up', onPress: () => native.device.share({ text: item.name }) }],
  }, [item.name]);

  const like = () => {
    const update = (i: Item) => (i.id === item.id ? { ...i, liked: !item.liked } : i);
    queries.setQueryData<Item>(['item', String(item.id)], (i) => i && update(i));
    queries.setQueryData<Item[]>(['items'], (list) => list?.map(update));
  };
  const review = async () => {
    const result = await nav.present<{ rating: number }>(`/items/${item.id}/review`);
    if (result) setRating(result.rating);
  };

  return (
    <article className="page">
      <h1>{item.name}</h1>
      <p className="price">{item.price}円</p>
      <div className="actions">
        <button aria-pressed={item.liked} onClick={like}>お気に入り</button>
        <button onClick={() => setCart(cart + 1)}>カートに入れる</button>
      </div>
      <p role="status">カート {cart}点</p>
      <input aria-label="メモ" placeholder="メモ" value={memo} onChange={(e) => setMemo(e.target.value)} />
      <p className="selectable">{item.description}</p>
      <List>
        <List.Row onPress={() => nav.push(`/items/${item.id + 1}`)}>次の商品</List.Row>
        <List.Row onPress={() => nav.replace(`/items/${item.id + 1}`)}>次の商品に差し替え</List.Row>
        <List.Row onPress={() => nav.push(`/items/${item.id}/reviews`)}>レビュー</List.Row>
        <List.Row detail={rating && `${rating}点`} onPress={review}>評価する</List.Row>
        <List.Row onPress={() => nav.popToRoot()}>商品一覧へ戻る</List.Row>
      </List>
      <p><Link to="https://example.com/">メーカーのサイト</Link></p>
      {item.description.split('。').filter(Boolean).map((line, i) => <p key={i}>{line}。</p>)}
    </article>
  );
}
