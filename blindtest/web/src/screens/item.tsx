import { Button, defineScreen, List, useRoute, useScreenOptions } from '@mnwui/react';
import { useState } from 'react';
import { items } from '../items';

export default defineScreen({
  route: '/items/:id',
  presentation: 'push',
  preload: true,
  component: ItemDetail,
});

function ItemDetail() {
  const { params } = useRoute();
  const item = items[Number(params.id) - 1]!;
  const [liked, setLiked] = useState(false);
  useScreenOptions({ title: item.name });
  return (
    <List>
      <List.Section>
        <List.Row detail={item.price}>価格</List.Row>
        <List.Row detail="あり">在庫</List.Row>
        <List.Row detail="1〜2日">発送</List.Row>
      </List.Section>
      <List.Section header="説明">
        <List.Row>毎日の暮らしで長く使えるように、素材と形を見直しました。手になじむ大きさで、しまう場所も選びません。</List.Row>
      </List.Section>
      <div style={{ display: 'grid', gap: 12, margin: document.documentElement.dataset.platform === 'android' ? 16 : '0 16px' }}>
        <Button>カートに入れる</Button>
        <Button variant="tinted" onClick={() => setLiked(!liked)}>{liked ? 'お気に入り済み' : 'お気に入り'}</Button>
        <Button variant="plain">お店に質問する</Button>
      </div>
    </List>
  );
}
