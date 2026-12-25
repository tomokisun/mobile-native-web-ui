import { List, defineScreen, useAppState, useNavigation, useScreenResult, useScreenState } from '@mnwui/react';

export default defineScreen({
  route: '/',
  presentation: 'tab-root',
  options: { title: 'ホーム', largeTitle: true, rightButtons: [{ id: 'add', systemIcon: 'plus', accessibilityLabel: '追加' }] },
  component: Home,
});

function Home() {
  const nav = useNavigation();
  const [cart] = useAppState('cart', 0);
  const [picked, setPicked] = useScreenState('picked', '');
  const [awaited, setAwaited] = useScreenState('awaited', '');
  useScreenResult<string>((result) => setPicked(result ?? 'none'));
  return (
    <List>
      <List.Section>
        <List.Row detail={<span id="cart">{cart}</span>}>カート</List.Row>
        <List.Row detail={<span id="picked">{picked}</span>}>useScreenResult</List.Row>
        <List.Row detail={<span id="awaited">{awaited}</span>} onPress={async () => setAwaited((await nav.push<string>('/pick')) ?? 'none')}>選ぶ</List.Row>
      </List.Section>
      <List.Section>
        {Array.from({ length: 30 }, (_, i) => <List.Row key={i} to={`/items/${i}`}>アイテム {i}</List.Row>)}
      </List.Section>
    </List>
  );
}
