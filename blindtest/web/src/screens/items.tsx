import { defineScreen, List } from '@mnwui/react';
import { items } from '../items';

export default defineScreen({
  route: '/',
  presentation: 'tab-root',
  options: { title: '商品', largeTitle: true },
  component: Items,
});

function Items() {
  return (
    <List>
      <List.Section>
        {items.map((item) => (
          <List.Row key={item.id} to={`/items/${item.id}`} subtitle={item.kind} detail={item.price}>{item.name}</List.Row>
        ))}
      </List.Section>
    </List>
  );
}
