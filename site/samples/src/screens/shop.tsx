import { List, defineScreen, useAppState, useNative, useScreenOptions } from '@mnwui/react';

export default defineScreen({
  route: '/shop',
  presentation: 'tab-root',
  options: { title: 'お店' },
  component: Shop,
});

const GOODS = ['コーヒー豆', 'マグカップ', 'ドリッパー'];

function Shop() {
  const [cart, setCart] = useAppState<string[]>('cart', []);
  const native = useNative();
  useScreenOptions({ title: cart.length > 0 ? `お店(${cart.length})` : 'お店' });

  const add = (name: string) => {
    void native.haptics.impact('light');
    void setCart([...cart, name]);
  };
  return (
    <List>
      <List.Section header="押すとカートに入ります">
        {GOODS.map((name) => <List.Row key={name} onPress={() => add(name)}>{name}</List.Row>)}
      </List.Section>
    </List>
  );
}
