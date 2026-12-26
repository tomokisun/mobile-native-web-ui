import { defineScreen, List, SegmentedControl, Switch } from '@mnwui/react';
import { useState } from 'react';

const SIZES = [{ value: 's', label: '小' }, { value: 'm', label: '標準' }, { value: 'l', label: '大' }];

export default defineScreen({
  route: '/settings',
  presentation: 'tab-root',
  options: { title: '設定', largeTitle: true },
  component: Settings,
});

function Settings() {
  const [push, setPush] = useState(true);
  const [mail, setMail] = useState(false);
  const [size, setSize] = useState('m');
  return (
    <List>
      <List.Section header="通知" footer="おすすめの商品を週に1回お届けします。">
        <List.Row accessory={<Switch label="プッシュ通知" checked={push} onChange={setPush} />}>プッシュ通知</List.Row>
        <List.Row accessory={<Switch label="メール" checked={mail} onChange={setMail} />}>メール</List.Row>
      </List.Section>
      <List.Section header="写真の大きさ">
        <List.Row><SegmentedControl label="写真の大きさ" options={SIZES} value={size} onChange={setSize} /></List.Row>
      </List.Section>
      <List.Section>
        <List.Row to="/items/1">最近見た商品</List.Row>
        <List.Row detail="1.0.0">バージョン</List.Row>
      </List.Section>
      <List.Section>
        <List.Row destructive onPress={() => {}}>ログアウト</List.Row>
      </List.Section>
    </List>
  );
}
