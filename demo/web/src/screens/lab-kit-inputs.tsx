import { CheckboxRow, Chip, ChipGroup, defineScreen, List, RadioGroup, Slider, Stepper, TextField } from '@mnwui/react';
import { useState } from 'react';

export default defineScreen({ route: '/lab/kit-inputs', presentation: 'push', options: { title: '入力の部品' }, component: LabKitInputs });

const FILTERS = ['新着', 'セール'];

function LabKitInputs() {
  const [milk, setMilk] = useState(false);
  const [size, setSize] = useState('M');
  const [count, setCount] = useState(1);
  const [volume, setVolume] = useState(0.4);
  const [saved, setSaved] = useState(0.4);
  const [filter, setFilter] = useState('新着');
  const [mail, setMail] = useState('');
  return (
    <>
      <List>
        <List.Section footer={`決定した音量 ${Math.round(saved * 100)}`}>
          <List.Row><Slider label="音量" value={volume} onChange={setVolume} onCommit={setSaved} valueText={`${Math.round(volume * 100)}%`} /></List.Row>
        </List.Section>
        <List.Section footer={`注文 ${milk ? '牛乳入り' : '牛乳なし'} ${size} ${count}杯`}>
          <CheckboxRow checked={milk} onChange={setMilk}>牛乳を入れる</CheckboxRow>
          <RadioGroup label="サイズ" value={size} onChange={setSize} options={['S', 'M'].map((value) => ({ value, label: `${value}サイズ` }))} />
          <List.Row accessory={<Stepper label="数量" value={count} onChange={setCount} min={1} max={9} />}>数量</List.Row>
        </List.Section>
      </List>
      <div className="bar">
        <ChipGroup label="絞り込み">
          {FILTERS.map((name) => <Chip key={name} selected={name === filter} onPress={() => setFilter(name)}>{name}</Chip>)}
        </ChipGroup>
      </div>
      <p className="result">{`${filter}を表示中`}</p>
      <List>
        <List.Section>
          <TextField label="メール" name="mail" type="email" value={mail} onChange={setMail} error={!mail || mail.includes('@') ? undefined : 'メールアドレスの形で入力してください'} />
        </List.Section>
      </List>
    </>
  );
}
