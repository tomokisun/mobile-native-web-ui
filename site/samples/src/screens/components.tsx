import { Button, EmptyState, List, SearchField, SegmentedControl, Switch, defineScreen } from '@mnwui/react';
import { useState } from 'react';

export default defineScreen({
  route: '/components',
  options: { title: '部品' },
  component: Components,
});

const FRUITS = ['りんご', 'みかん', 'ぶどう'];

function Components() {
  const [text, setText] = useState('');
  const [size, setSize] = useState('m');
  const [on, setOn] = useState(true);
  const hits = FRUITS.filter((name) => name.includes(text));
  return (
    <>
      <SearchField placeholder="果物を検索" value={text} onChange={setText} />
      {hits.length === 0 ? <EmptyState title="見つかりません" /> : (
        <List>
          <List.Section header="果物">
            {hits.map((name) => <List.Row key={name} subtitle="産地直送" detail="3個">{name}</List.Row>)}
          </List.Section>
          <List.Section header="設定">
            <List.Row accessory={<Switch label="通知" checked={on} onChange={setOn} />}>通知</List.Row>
            <List.Row destructive onPress={() => setOn(false)}>初期設定に戻す</List.Row>
          </List.Section>
        </List>
      )}
      <div className="page">
        <SegmentedControl label="サイズ" value={size} onChange={setSize} options={[{ value: 's', label: '小' }, { value: 'm', label: '中' }, { value: 'l', label: '大' }]} />
        <Button>注文する</Button>
        <Button variant="tinted">あとで</Button>
        <Button variant="plain" destructive>取り消す</Button>
      </div>
    </>
  );
}
