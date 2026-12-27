import { List, Switch, defineScreen, native as modules, supports, useAppState, useNative, useNativeEvent, useScreenOptions, useScreenState } from '@mnwui/react';

export default defineScreen({
  route: '/settings',
  presentation: 'tab-root',
  options: { title: '設定', largeTitle: true },
  component: () => {
    const native = useNative();
    const [on, setOn] = useAppState('on', false);
    useScreenOptions({ leftButtons: [{ id: 'edit', title: '編集', onPress: () => void setOn(true) }] });
    const [cart] = useAppState('cart', 0);
    const [probed, setProbed] = useScreenState('probed', '');
    const [ticks, setTicks] = useScreenState('ticks', '');
    useNativeEvent('probe.tick', ({ index }) => setTicks((seen) => `${seen}${index}`));
    const probe = async () => {
      const last = await modules.probe.tick({ times: 3 });
      const note = await modules.probe.note({ name: 'メモ' });
      const loaded = await (await fetch(note.url)).text();
      const failure = await modules.probe.fail().catch((error) => `${error.code}: ${error.message}`);
      setProbed([supports('probe.tick'), last.index, last.screenUrl, note.text === loaded && loaded, failure].join(' | '));
    };
    return (
      <List>
        <List.Section>
          <List.Row accessory={<Switch label="通知" checked={on} onChange={(v) => void setOn(v)} />}>通知</List.Row>
          <List.Row detail={<span id="cart">{cart}</span>}>カート</List.Row>
          <List.Row to="/about">このアプリについて</List.Row>
          <List.Row onPress={() => void native.alert({ title: '確認' })}>アラート</List.Row>
          <List.Row onPress={() => void probe()} detail={<span id="ticks">{ticks}</span>}>独自機能</List.Row>
          <List.Row><span id="probed">{probed}</span></List.Row>
        </List.Section>
      </List>
    );
  },
});
