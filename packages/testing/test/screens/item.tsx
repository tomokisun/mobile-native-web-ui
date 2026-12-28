import {
  List, authFetch, defineScreen, query, useAppState, useLoaderData, useNative, useNavigation, useScreenOptions, useScreenState, type LoaderArgs,
} from '@mnwui/react';
import { useState } from 'react';

const getJson = async (path: string, init?: RequestInit) => {
  const response = await authFetch(`https://api.example.com${path}`, init);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
};
const loader = ({ params }: LoaderArgs) => query(['item', params.id], () => getJson(`/items/${params.id}`) as Promise<{ name: string }>);

export default defineScreen({ route: '/items/:id', options: { title: '商品', pullToRefresh: true }, loader, component: Item });

function Item() {
  const item = useLoaderData<typeof loader>();
  const nav = useNavigation();
  const native = useNative();
  const [cart, setCart] = useAppState('cart', 0);
  const [memo, setMemo] = useScreenState('memo', '');
  const [message, setMessage] = useState('');
  const remove = async () => {
    const answer = await native.alert({ title: '削除しますか', buttons: [{ id: 'cancel', title: 'やめる', style: 'cancel' }, { id: 'delete', title: '削除' }] });
    if (answer !== 'delete') return;
    await getJson('/items/1', { method: 'DELETE' }).then(() => nav.pop('deleted'), (error: Error) => setMessage(error.message));
  };
  useScreenOptions({
    title: item.name,
    rightButtons: [
      { id: 'delete', systemIcon: 'trash', accessibilityLabel: '削除', onPress: remove },
      { id: 'more', title: 'その他', menu: [{ id: 'buy', title: '買う', onPress: () => void setCart(cart + 1) }] },
    ],
    onBack: () => memo === '',
  });
  return (
    <List>
      <List.Section>
        <List.Row>{item.name}</List.Row>
        <List.Row detail={cart}>カート</List.Row>
        <List.Row onPress={() => void nav.present<string>('/colors').then((color) => setMessage(`色は${color}`))}>色を選ぶ</List.Row>
        <List.Row onPress={() => void native.getPosition().then((p) => setMessage(String(p.latitude)), (e) => setMessage(e.code))}>現在地</List.Row>
        <List.Row onPress={() => void native.login().then((ok) => setMessage(ok ? 'ログインした' : 'ログインしない'))}>ログイン</List.Row>
      </List.Section>
      <input aria-label="メモ" value={memo} onChange={(event) => setMemo(event.target.value)} />
      <p role="status">{message}</p>
    </List>
  );
}
