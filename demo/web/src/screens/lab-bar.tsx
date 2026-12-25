import { useState } from 'react';
import { defineScreen, List, Switch, useScreenOptions } from '@mnwui/react';

export default defineScreen({
  route: '/lab/bar',
  presentation: 'push',
  options: { title: 'ナビバー' },
  component: LabBar,
});

function LabBar() {
  const [count, setCount] = useState(0);
  const [disabled, setDisabled] = useState(false);
  const [hidden, setHidden] = useState(false);
  useScreenOptions({
    title: count === 0 ? 'ナビバー' : `${count}回`,
    rightButtons: hidden ? [] : [{ id: 'add', title: '追加', disabled, onPress: () => setCount((c) => c + 1) }],
  }, [count, disabled, hidden]);
  return (
    <List>
      <List.Row accessory={<Switch label="ボタンを無効にする" checked={disabled} onChange={setDisabled} />}>ボタンを無効にする</List.Row>
      <List.Row accessory={<Switch label="ボタンを消す" checked={hidden} onChange={setHidden} />}>ボタンを消す</List.Row>
    </List>
  );
}
