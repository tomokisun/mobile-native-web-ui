import {
  Button, List, defineScreen, query, useAppState, useLoaderData, useNative, useNavigation, useRoute, useScreenOptions, type LoaderArgs,
} from '@mnwui/react';
import { useState } from 'react';
import { HttpError, api, type Review } from '../api';

const loader = ({ params }: LoaderArgs) => query(['item', params.id], () => api.item(params.id));

export default defineScreen({ route: '/items/:id', preload: true, loader, component: Item });

function Item() {
  const item = useLoaderData<typeof loader>();
  const { params } = useRoute<{ id: string }>();
  const nav = useNavigation();
  const native = useNative();
  const [cart, setCart] = useAppState('cart', 0);
  const [review, setReview] = useState<Review>();

  async function addToCart(): Promise<void> {
    try {
      await setCart((await api.addToCart(params.id)).count);
      void native.toast('カートに入れました');
    } catch (error) {
      if (error instanceof HttpError && error.status === 401) {
        if (await native.login()) await addToCart();
        return;
      }
      const retry = await native.alert({
        title: 'カートに入れられませんでした',
        buttons: [{ id: 'cancel', title: 'やめる', style: 'cancel' }, { id: 'retry', title: 'もう一度' }],
      });
      if (retry === 'retry') await addToCart();
    }
  }

  useScreenOptions({
    title: item.name,
    rightButtons: [{ id: 'share', systemIcon: 'square.and.arrow.up', accessibilityLabel: '共有', onPress: () => void native.share({ url: `https://example.com/items/${params.id}` }) }],
  });
  return (
    <List>
      <List.Section>
        <List.Row detail={`${item.price}円`}>価格</List.Row>
        <List.Row detail={`${cart}点`}>カート</List.Row>
        {review && <List.Row detail={`★${review.stars}`}>{review.text}</List.Row>}
      </List.Section>
      <Button onPress={addToCart}>カートに入れる</Button>
      <Button onPress={async () => setReview(await nav.present<any>(`/items/${params.id}/review`))}>レビューを書く</Button>
    </List>
  );
}
