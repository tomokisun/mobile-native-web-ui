import { List, defineScreen, query, useLoaderData } from '@mnwui/react';
import { api } from '../api';

const loader = () => query(['items'], api.listItems);

export default defineScreen({
  route: '/',
  presentation: 'tab-root',
  options: { title: '商品', largeTitle: true },
  loader,
  component: Home,
});

function Home() {
  const items = useLoaderData<typeof loader>();
  return (
    <List>
      <List.Section>
        {items.map((item) => <List.Row key={item.id} to={`/items/${item.id}`}>{item.name}</List.Row>)}
      </List.Section>
      <List.Section>
        <List.Row to="/about">このアプリについて</List.Row>
      </List.Section>
    </List>
  );
}
