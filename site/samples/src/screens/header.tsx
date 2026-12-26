import { List, Switch, defineScreen, useNative, useScreenOptions } from '@mnwui/react';
import { useState } from 'react';

export default defineScreen({
  route: '/header',
  options: { title: '写真', largeTitle: true },
  component: Header,
});

function Header() {
  const native = useNative();
  const [selecting, setSelecting] = useState(false);
  const [order, setOrder] = useState('new');

  useScreenOptions({
    title: selecting ? '項目を選択' : '写真',
    largeTitle: !selecting,
    leftButtons: selecting ? [{ id: 'all', title: 'すべて選択', onPress: () => void native.toast('すべて選択しました') }] : [],
    rightButtons: [
      { id: 'select', title: selecting ? '完了' : '選択', style: selecting ? 'prominent' : 'plain', onPress: () => setSelecting(!selecting) },
      {
        id: 'more', systemIcon: 'ellipsis.circle', accessibilityLabel: '並べ替え',
        menu: [
          { id: 'new', title: '新しい順', checked: order === 'new', onPress: () => setOrder('new') },
          { id: 'old', title: '古い順', checked: order === 'old', onPress: () => setOrder('old') },
        ],
      },
    ],
  });

  return (
    <List>
      <List.Section>
        <List.Row accessory={<Switch label="選択中" checked={selecting} onChange={setSelecting} />}>選択中</List.Row>
        <List.Row detail={order === 'new' ? '新しい順' : '古い順'}>並び</List.Row>
      </List.Section>
    </List>
  );
}
