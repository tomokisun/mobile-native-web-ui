import { CheckboxRow, defineScreen, List, RadioGroup, TextField } from '@mnwui/react';
import { useState } from 'react';

const SIZES = [{ value: 's', label: 'S' }, { value: 'm', label: 'M' }, { value: 'l', label: 'L' }];

export default defineScreen({ route: '/inputs', presentation: 'push', options: { title: '注文' }, component: Inputs });

function Inputs() {
  const [name, setName] = useState('');
  const [town, setTown] = useState('札幌市');
  const [mail, setMail] = useState('hanako@');
  const [gift, setGift] = useState(true);
  const [receipt, setReceipt] = useState(false);
  const [size, setSize] = useState('m');
  return (
    <List>
      <List.Section>
        <TextField label="名前" name="name" value={name} onChange={setName} />
        <TextField label="市区町村" name="town" value={town} onChange={setTown} help="番地は次の画面で入力します" />
        <TextField label="メール" name="mail" value={mail} onChange={setMail} error="メールアドレスの形で入力してください" />
      </List.Section>
      <List.Section>
        <CheckboxRow checked={gift} onChange={setGift}>ギフト包装</CheckboxRow>
        <CheckboxRow checked={receipt} onChange={setReceipt}>領収書</CheckboxRow>
      </List.Section>
      <List.Section>
        <RadioGroup label="サイズ" value={size} onChange={setSize} options={SIZES} />
      </List.Section>
    </List>
  );
}
