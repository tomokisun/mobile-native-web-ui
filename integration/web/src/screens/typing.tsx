import { Button, defineScreen, List, TextField, useNavigation, useRoute } from '@mnwui/react';
import { useState } from 'react';

/** Everything that happens to text on its way into a page. */
export default defineScreen({
  route: '/typing',
  options: { title: '入力' },
  component: () => {
    const nav = useNavigation();
    const { query } = useRoute();
    const [family, setFamily] = useState('');
    const [phone, setPhone] = useState('');
    const [message, setMessage] = useState('');
    const [sent, setSent] = useState<string[]>([]);
    return (
      <List>
        <List.Section>
          <TextField label="姓" name="family" autoFocus={query.has('focus')} value={family} onChange={setFamily} />
          <TextField label="電話" name="phone" value={phone} onChange={(text) => setPhone(text.normalize('NFKC'))} />
          <TextField label="メッセージ" name="message" value={message} onChange={setMessage} />
        </List.Section>
        <List.Section>
          <List.Row onPress={() => setMessage('東京都')}>東京都</List.Row>
        </List.Section>
        <List.Section>
          <List.Row onPress={() => void nav.push('/items/1')}>次へ</List.Row>
          <List.Row detail={<span id="sent">{sent.join('|')}</span>}>送ったもの</List.Row>
        </List.Section>
        <Button onMouseDown={(event) => event.preventDefault()} onPress={() => { setSent([...sent, message]); setMessage(''); }}>送信</Button>
      </List>
    );
  },
});
