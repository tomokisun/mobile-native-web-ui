import { List, Switch, defineScreen, useAppState, useNative, useScreenOptions } from '@mnwui/react';

export default defineScreen({
  route: '/settings',
  presentation: 'tab-root',
  options: { title: '設定', largeTitle: true },
  component: () => {
    const native = useNative();
    const [on, setOn] = useAppState('on', false);
    useScreenOptions({ leftButtons: [{ id: 'edit', title: '編集', onPress: () => void setOn(true) }] });
    const [cart] = useAppState('cart', 0);
    return (
      <List>
        <List.Section>
          <List.Row accessory={<Switch label="通知" checked={on} onChange={(v) => void setOn(v)} />}>通知</List.Row>
          <List.Row detail={<span id="cart">{cart}</span>}>カート</List.Row>
          <List.Row to="/about">このアプリについて</List.Row>
          <List.Row onPress={() => void native.alert({ title: '確認' })}>アラート</List.Row>
        </List.Section>
      </List>
    );
  },
});
