import { List, defineScreen, query, useLoaderData } from '@mnwui/react';
import { api } from '../api';

const loader = () => query(['items'], api.items);

export default defineScreen({
  route: '/',
  presentation: 'tab-root',
  options: { title: '商品', largeTitle: true, pullToRefresh: true },
  loader,
  component: Items,
});

function Items() {
  const items = useLoaderData<typeof loader>();
  return (
    <List>
      <List.Section>
        {items.map((item) => <List.Row key={item.id} to={`/items/${item.id}`} detail={`${item.price}円`}>{item.name}</List.Row>)}
      </List.Section>
    </List>
  );
}
