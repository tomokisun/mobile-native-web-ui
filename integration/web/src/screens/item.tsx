import { List, appState, defineScreen, invalidateQueries, query, useAppState, useLoaderData, useNavigation, useScreenLifecycle, useScreenOptions, useScreenState } from '@mnwui/react';

let fetches = 0;
const loader = ({ params }: { params: Record<string, string> }) =>
  query(['item', params.id], async () => ({ name: `アイテム ${params.id}`, fetches: ++fetches }));

export default defineScreen({ route: '/items/:id', preload: true, loader, component: Item });

function Item() {
  const item = useLoaderData<typeof loader>();
  const nav = useNavigation();
  const [cart, setCart] = useAppState('cart', 0);
  const [log, setLog] = useScreenState<string[]>('log', []);
  const add = (name: string) => () => setLog((l) => [...l, name]);
  useScreenOptions({ title: item.name, rightButtons: [{ id: 'cart', title: 'カートへ', onPress: () => void setCart(cart + 1) }], onRefresh: add('refresh') });
  useScreenLifecycle({ onAppear: add('appear'), onFocus: add('focus'), onBlur: add('blur'), onDisappear: add('disappear') });
  return (
    <List>
      <List.Section>
        <List.Row detail={<span id="cart">{cart}</span>}>カート</List.Row>
        <List.Row detail={<span id="log">{log.join(' ')}</span>}>ログ</List.Row>
        <List.Row accessory={<input name="memo" aria-label="メモ" />}>メモ</List.Row>
        <List.Row onPress={() => void nav.push(`/items/${item.name.split(' ')[1]}1`)}>次へ</List.Row>
        <List.Row onPress={() => void nav.replace('/items/999')}>差し替え</List.Row>
        <List.Row onPress={() => void invalidateQueries(['item'])}>無効化</List.Row>
        <List.Row onPress={() => void appState.set('cart', null)}>空にする</List.Row>
      </List.Section>
      <List.Section>{Array.from({ length: 40 }, (_, i) => <List.Row key={i}>行 {i}</List.Row>)}</List.Section>
      <List.Section><List.Row onPress={() => { throw new RangeError(`secret of ${item.name}`); }}>例外</List.Row></List.Section>
    </List>
  );
}
