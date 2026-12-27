import { Badge, Card, Chip, ChipGroup, defineScreen, List, ProgressBar, Slider, Spinner } from '@mnwui/react';
import { useState } from 'react';

export default defineScreen({ route: '/display', presentation: 'push', options: { title: '再生' }, component: Display });

function Display() {
  const [volume, setVolume] = useState(0.4);
  const [chosen, setChosen] = useState('新着');
  return (
    <List>
      <div style={{ display: 'grid', gap: 16, padding: 16 }}>
        <ChipGroup label="絞り込み">
          {['新着', 'セール', '在庫あり'].map((name) => <Chip key={name} selected={chosen === name} onPress={() => setChosen(name)}>{name}</Chip>)}
        </ChipGroup>
        <Slider label="音量" value={volume} onChange={setVolume} />
        <ProgressBar label="ダウンロード" value={0.6} />
        <Card>雨の日に聴く曲</Card>
        <Card onPress={() => {}}>朝の散歩に合う曲</Card>
        <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}><Spinner label="読み込み中" size="large" /><Badge count={3} label="未読3件" /></div>
      </div>
    </List>
  );
}
