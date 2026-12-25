import { useState } from 'react';
import { defineScreen, List, useNavigation, useScreenLifecycle } from '@mnwui/react';

export default defineScreen({
  route: '/lab/lifecycle',
  presentation: 'push',
  options: { title: 'ライフサイクル' },
  component: LabLifecycle,
});

function LabLifecycle() {
  const nav = useNavigation();
  const [counts, setCounts] = useState({ 表示: 0, 非表示: 0, 復帰: 0, 背面: 0 });
  const count = (key: keyof typeof counts) => () => setCounts((c) => ({ ...c, [key]: c[key] + 1 }));
  useScreenLifecycle({ onShow: count('表示'), onHide: count('非表示'), onForeground: count('復帰'), onBackground: count('背面') });
  return (
    <List>
      {Object.entries(counts).map(([label, n]) => <List.Row key={label}>{label} {n}回</List.Row>)}
      <List.Row onPress={() => nav.push('/items/1')}>商品1へ</List.Row>
    </List>
  );
}
