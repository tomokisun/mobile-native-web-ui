import { useState } from 'react';
import { defineScreen, EmptyState, List, SearchField, SegmentedControl, Switch } from '@mnwui/react';

export default defineScreen({
  route: '/lab/kit',
  presentation: 'push',
  options: { title: 'UIキット' },
  component: LabKit,
});

const FRUITS = ['りんご', 'みかん', 'ぶどう'];

function LabKit() {
  const [on, setOn] = useState(false);
  const [size, setSize] = useState('S');
  const [text, setText] = useState('');
  const hits = FRUITS.filter((f) => f.includes(text));
  return (
    <>
      <List>
        <List.Row accessory={<Switch label="通知" checked={on} onChange={setOn} />}>通知</List.Row>
      </List>
      <SegmentedControl label="サイズ" options={['S', 'M', 'L'].map((v) => ({ value: v, label: v }))} value={size} onChange={setSize} />
      <SearchField placeholder="果物を検索" value={text} onChange={setText} />
      {hits.length > 0 ? <List>{hits.map((f) => <List.Row key={f}>{f}</List.Row>)}</List> : <EmptyState title="見つかりません" />}
    </>
  );
}
