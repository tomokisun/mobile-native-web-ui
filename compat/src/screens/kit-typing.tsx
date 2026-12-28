import { Button, defineScreen, List, SearchField, TextField, useAppState, useRoute } from '@mnwui/react';
import { useState } from 'react';

export default defineScreen({ route: '/kit-typing', options: { title: '入力' }, component: Typing });

const halfWidth = (text: string) => text.normalize('NFKC');

function Typing() {
  const { query } = useRoute();
  const [family, setFamily] = useState('');
  const [given, setGiven] = useState('');
  const [phone, setPhone] = useState('');
  const [memo, setMemo] = useState('');
  const [sent, setSent] = useState(0);
  const [note, setNote] = useAppState('note', '');
  const [message, setMessage] = useState('');
  const [messages, setMessages] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [found, setFound] = useState('');
  return (
    <>
      <SearchField autoFocus={query.has('search')} placeholder="店を検索" value={search} onChange={setSearch} onSubmit={() => setFound(search)} />
      <p id="found">{found}</p>
      <form onSubmit={(event) => { event.preventDefault(); setSent(sent + 1); }}>
        <List>
          <List.Section>
            <TextField label="姓" name="family" value={family} onChange={setFamily} />
            <TextField label="名" name="given" value={given} onChange={setGiven} />
            <TextField label="電話" name="phone" value={phone} onChange={(text) => setPhone(halfWidth(text))} />
            <TextField label="備考" name="memo" multiline value={memo} onChange={setMemo} />
            <TextField label="会社" name="company" value={note} onChange={(text) => void setNote(text)} />
          </List.Section>
        </List>
        <p id="sent">{sent}</p>
        <Button type="submit">保存</Button>
      </form>
      <TextField label="メッセージ" value={message} onChange={setMessage} />
      <Button onMouseDown={(event) => event.preventDefault()} onPress={() => { setMessages([...messages, message]); setMessage(''); }}>送信</Button>
      <Button onMouseDown={(event) => event.preventDefault()} onPress={() => setMessage('東京都')}>東京都</Button>
      <p id="messages">{messages.join('|')}</p>
    </>
  );
}
