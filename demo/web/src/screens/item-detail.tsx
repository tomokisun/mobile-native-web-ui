import { useState } from 'react';
import {
  Button, defineScreen, Link, List, query, queryClient, useAppState, useLoaderData, useNavigation, useScreenOptions, useScreenState,
  type LoaderArgs,
} from '@mnwui/react';
import { api, type Item } from '../api';

const loader = ({ params }: LoaderArgs) => query(['item', params.id], () => api.getItem(Number(params.id)));

export default defineScreen({
  route: '/items/:id',
  presentation: 'push',
  options: { title: '商品詳細' },
  preload: true,
  loader,
  component: ItemDetail,
});

function ItemDetail() {
  const item = useLoaderData<typeof loader>();
  const nav = useNavigation();
  const [cart, setCart] = useAppState('cart.count', 0);
  const [memo, setMemo] = useScreenState('memo', '');
  const [rating, setRating] = useState<string>();

  useScreenOptions({
    title: item.name,
    rightButtons: [{ id: 'share', systemIcon: 'square.and.arrow.up', accessibilityLabel: '共有', onPress: () => void nav.share(item.name) }],
  });

  const like = () => {
    const update = (i: Item) => (i.id === item.id ? { ...i, liked: !item.liked } : i);
    queryClient.setQueryData<Item>(['item', String(item.id)], (i) => i && update(i));
    queryClient.setQueryData<Item[]>(['items'], (list) => list?.map(update));
  };
  const review = async () => {
    const result = await nav.present<{ rating: string }>(`/items/${item.id}/review`);
    if (result) setRating(result.rating);
  };

  return (
    <article className="page">
      <h1>{item.name}</h1>
      <p className="price">{item.price}円</p>
      <div className="actions">
        <Button variant="tinted" aria-pressed={item.liked} onClick={like}>お気に入り</Button>
        <Button onClick={() => void setCart(cart + 1)}>カートに入れる</Button>
      </div>
      <p role="status">カート {cart}点</p>
      <input aria-label="メモ" placeholder="メモ" value={memo} onChange={(e) => setMemo(e.target.value)} />
      <p className="selectable">{item.description}</p>
      <List>
        <List.Row to={`/items/${item.id + 1}`}>次の商品</List.Row>
        <List.Row onPress={() => void nav.replace(`/items/${item.id + 1}`)}>次の商品に差し替え</List.Row>
        <List.Row to={`/items/${item.id}/reviews`}>レビュー</List.Row>
        <List.Row detail={rating && `${rating}点`} onPress={() => void review()}>評価する</List.Row>
        <List.Row onPress={() => void nav.popToRoot()}>商品一覧へ戻る</List.Row>
      </List>
      <p><Link to="https://example.com/">メーカーのサイト</Link></p>
      <p className="selectable">{item.description}</p>
    </article>
  );
}
