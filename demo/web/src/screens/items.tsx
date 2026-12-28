import { useState } from 'react';
import { defineScreen, List, query, queryClient, useAppState, useLoaderData, useNavigation, useScreenOptions } from '@mnwui/react';
import { api } from '../api';

const loader = () => query(['items'], async () => {
  const items = await api.listItems();
  console.log(`like: list fetch ${items[0]?.liked}`);
  return items;
});

export default defineScreen({
  route: '/',
  presentation: 'tab-root',
  options: { title: '商品', largeTitle: true },
  loader,
  component: Items,
});

function Items() {
  const items = useLoaderData<typeof loader>();
  console.log(`like: list render ${items[0]?.liked}`);
  const nav = useNavigation();
  const [stockOnly] = useAppState('filter.stockOnly', false);
  const [refreshed, setRefreshed] = useState(0);
  useScreenOptions({
    rightButtons: [{ id: 'filter', title: '絞り込み', onPress: () => void nav.push('/filter') }],
    onRefresh: async () => {
      await queryClient.refetchQueries({ queryKey: ['items'] });
      setRefreshed((n) => n + 1);
    },
  });

  return (
    <List>
      {refreshed > 0 && <List.Row>{`更新 ${refreshed}回`}</List.Row>}
      {items.filter((item) => !stockOnly || item.inStock).map((item) => (
        <List.Row key={item.id} detail={item.liked ? 'お気に入り' : `${item.price}円`} onPress={() => void nav.push(`/items/${item.id}`)}>
          {item.name}
        </List.Row>
      ))}
    </List>
  );
}
