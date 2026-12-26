import { EmptyState, List, defineScreen, useAppState } from '@mnwui/react';

export default defineScreen({
  route: '/cart',
  presentation: 'tab-root',
  options: { title: 'カート' },
  component: Cart,
});

function Cart() {
  const [cart, setCart] = useAppState<string[]>('cart', []);
  if (cart.length === 0) return <EmptyState title="カートは空です" />;
  return (
    <List>
      <List.Section>
        {cart.map((name, i) => <List.Row key={i}>{name}</List.Row>)}
      </List.Section>
      <List.Section>
        <List.Row destructive onPress={() => void setCart(null)}>空にする</List.Row>
      </List.Section>
    </List>
  );
}
