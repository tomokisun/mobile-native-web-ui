import {
  Avatar, Badge, Button, Card, Checkbox, CheckboxRow, Chip, ChipGroup, defineScreen, List, ProgressBar, RadioGroup, Skeleton, SkeletonRows,
  Slider, Spinner, Stepper, Switch, Tag, TextField, useScreenState,
} from '@mnwui/react';
import { useState } from 'react';

export default defineScreen({ route: '/kit', options: { title: 'Kit' }, component: Kit });

type Size = 's' | 'm' | 'l';

function Kit() {
  const [name, setName] = useScreenState('name', '');
  const [mail, setMail] = useState('hanako@');
  const [note, setNote] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [done, setDone] = useState([true, false]);
  const [size, setSize] = useState<Size>('m');
  const [volume, setVolume] = useState(0.4);
  const [saved, setSaved] = useState(0.4);
  const [count, setCount] = useState(1);
  const [filters, setFilters] = useState(['新着']);
  const [people, setPeople] = useState(['佐藤', '鈴木']);
  const [presses, setPresses] = useState(0);
  const all = done.every(Boolean);
  return (
    <>
      <List>
        <List.Section header="入力欄">
          <TextField label="名前" name="name" value={name} onChange={setName} placeholder="山田 花子" />
          <TextField label="メール" name="mail" type="email" value={mail} onChange={setMail} error={/@./.test(mail) ? undefined : 'メールアドレスの形で入力してください'} />
          <TextField label="メモ" name="note" multiline value={note} onChange={setNote} help="店に伝わります" />
        </List.Section>
        <List.Section header="チェックボックス">
          <List.Row accessory={<Checkbox label="すべて" checked={all} indeterminate={!all && done.some(Boolean)} onChange={(on) => setDone([on, on])} />}>すべて</List.Row>
          {['牛乳', 'パン'].map((item, i) => (
            <CheckboxRow key={item} checked={done[i]} onChange={(on) => setDone(done.map((d, j) => (i === j ? on : d)))} subtitle={i ? '8枚切り' : undefined}>{item}</CheckboxRow>
          ))}
          <CheckboxRow checked={agreed} onChange={setAgreed} disabled>選べない項目</CheckboxRow>
        </List.Section>
        <List.Section header="ラジオボタン">
          <RadioGroup
            label="サイズ" value={size} onChange={setSize}
            options={[{ value: 's', label: 'S' }, { value: 'm', label: 'M', subtitle: 'いちばん人気' }, { value: 'l', label: 'L', disabled: true }]}
          />
        </List.Section>
        <List.Section header="数" footer={`決定した音量 ${Math.round(saved * 100)}`}>
          <List.Row><Slider label="音量" value={volume} onChange={setVolume} onCommit={setSaved} valueText={`${Math.round(volume * 100)}%`} /></List.Row>
          <List.Row detail={count} accessory={<Stepper label="数量" value={count} onChange={setCount} min={1} max={9} />}>数量</List.Row>
          <List.Row accessory={<Switch label="通知" checked onChange={() => {}} />}>通知</List.Row>
        </List.Section>
        <List.Section header="人">
          <List.Row leading={<Avatar name="佐藤 花子" />} subtitle="オンライン" accessory={<Badge count={3} label="未読3件" />} to="/kit">佐藤 花子</List.Row>
          <List.Row leading={<Avatar name="Taro Yamada" />} accessory={<Badge label="更新あり" />}>Taro Yamada</List.Row>
        </List.Section>
        <List.Section header="読み込み中">
          <SkeletonRows count={2} leading={40} subtitle />
        </List.Section>
      </List>
      <div style={{ display: 'grid', gap: 16, padding: 16, background: 'var(--mnwui-background)', color: 'var(--mnwui-label)' }}>
        <TextField label="一覧の外" value={name} onChange={setName} help="ひとことの説明" />
        <Card onPress={() => setPresses(presses + 1)}>押せるカード {presses}</Card>
        <Card><Skeleton height={80} /><p>カードの中の文</p><ProgressBar label="アップロード" value={0.6} /></Card>
        <ProgressBar label="準備中" />
        <p style={{ display: 'flex', flexWrap: 'wrap', gap: 8, margin: 0 }}>
          <Tag>下書き</Tag><Tag tone="tint">予約</Tag><Tag tone="success">完了</Tag><Tag tone="warning">確認待ち</Tag><Tag tone="destructive">期限切れ</Tag>
        </p>
        <ChipGroup label="絞り込み">
          {['新着', 'セール', '在庫あり'].map((f) => (
            <Chip key={f} selected={filters.includes(f)} onPress={() => setFilters(filters.includes(f) ? filters.filter((x) => x !== f) : [...filters, f])}>{f}</Chip>
          ))}
        </ChipGroup>
        <ChipGroup label="宛先">{people.map((p) => <Chip key={p} onRemove={() => setPeople(people.filter((x) => x !== p))}>{p}</Chip>)}</ChipGroup>
        <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}><Spinner label="読み込み中" /><Spinner label="読み込み中(大)" size="large" /><Button>保存</Button></div>
      </div>
    </>
  );
}
