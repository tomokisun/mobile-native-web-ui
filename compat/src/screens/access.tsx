import { announce, Button, Card, Chip, defineScreen, EmptyState, List, SearchField, SegmentedControl, Switch, TextField } from '@mnwui/react';
import { useState } from 'react';

export default defineScreen({ route: '/access', options: { title: 'Access' }, component: Access });

/** What `/kit` leaves out, with texts as long as those of real apps. */
function Access() {
  const [on, setOn] = useState(true);
  const [period, setPeriod] = useState('week');
  const [text, setText] = useState('');
  const [archived, setArchived] = useState(false);
  return (
    <>
      <SearchField placeholder="商品を検索" value={text} onChange={(next) => { setText(next); announce('3件見つかりました'); }} />
      <List>
        <List.Section header="お知らせの設定" footer="いつでも変えられます">
          <List.Row accessory={<Switch label="新着メッセージの通知" checked={on} onChange={setOn} />}>新着メッセージの通知</List.Row>
          <List.Row accessory={<Switch label="配信の停止" checked={!on} onChange={(off) => setOn(!off)} />}>配信の停止</List.Row>
          <List.Row to="/access" detail="毎週月曜日" subtitle="まとめて受け取る曜日">配信する曜日</List.Row>
          <List.Row destructive onPress={() => {}}>アカウントを削除</List.Row>
        </List.Section>
        <List.Section header="受信箱">
          {!archived && <List.Row to="/access" subtitle="打ち合わせの時間について" actions={[{ title: '削除', destructive: true, onPress: () => {} }, { title: 'アーカイブ', onPress: () => setArchived(true) }]}>佐藤 花子</List.Row>}
          <List.Row to="/access">鈴木 太郎</List.Row>
        </List.Section>
      </List>
      <div style={{ display: 'grid', gap: 16, padding: 16, background: 'var(--mnwui-background)', color: 'var(--mnwui-label)' }}>
        <SegmentedControl
          label="期間" value={period} onChange={setPeriod}
          options={[{ value: 'day', label: '日' }, { value: 'week', label: '週' }, { value: 'month', label: '月ごと' }, { value: 'year', label: '年ごと' }]}
        />
        <Button>変更を保存する</Button>
        <Button variant="tinted">あとで見る</Button>
        <Button variant="plain">詳しい説明</Button>
        <Button destructive>すべて削除</Button>
        <Button variant="tinted" destructive>選んだものを削除</Button>
        <Chip selected onPress={() => {}}>在庫あり</Chip>
        <Card onPress={() => {}}>押せるカード</Card>
        <TextField label="お届け先の住所" value={text} onChange={setText} />
        <EmptyState title="見つかりません" message="別の言葉で探してください" />
      </div>
    </>
  );
}
