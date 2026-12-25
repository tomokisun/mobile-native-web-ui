import { defineScreen, useLoaderData, useNavigation, useRefresh, useScreenOptions, List } from '@mnwui/react';
import { api, type Item } from '../api';

export default defineScreen({
  route: '/items',
  presentation: 'tab-root',
  options: { title: '商品', largeTitle: true, pullToRefresh: true },
  loader: ({ query }) => query(['items'], () => api.listItems()),
  component: Items,
});

function Items() {
  const items = useLoaderData<Item[]>();
  const nav = useNavigation();
  const refreshCount = useRefresh();
  useScreenOptions({
    rightButtons: [{ id: 'filter', title: '絞り込み', systemIcon: 'line.3.horizontal.decrease', onPress: () => nav.push('/filter') }],
  }, []);

  return (
    <List>
      {refreshCount > 0 && <List.Row>更新 {refreshCount}回</List.Row>}
      {items.map((item) => (
        <List.Row key={item.id} detail={item.liked ? 'お気に入り' : `${item.price}円`} onPress={() => nav.push(`/items/${item.id}`)}>
          {item.name}
        </List.Row>
      ))}
    </List>
  );
}
