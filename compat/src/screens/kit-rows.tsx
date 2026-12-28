import { Avatar, defineScreen, List, SegmentedControl, useNative } from '@mnwui/react';
import { useState } from 'react';

export default defineScreen({ route: '/kit-rows', options: { title: 'Rows' }, component: Rows });

const MAILS = Array.from({ length: 30 }, (_, i) => `メール${i + 1}`);
const move = <T,>(list: T[], from: number, to: number) => { const next = list.toSpliced(from, 1); next.splice(to, 0, list[from]); return next; };

function Rows() {
  const [mode, setMode] = useState<'swipe' | 'move'>('swipe');
  const [mails, setMails] = useState(MAILS);
  const [log, setLog] = useState('なし');
  const { alert } = useNative();
  const remove = (mail: string) => setMails((now) => now.filter((m) => m !== mail));
  return (
    <>
      <div style={{ padding: 8 }}>
        <SegmentedControl label="操作" value={mode} onChange={setMode} options={[{ value: 'swipe', label: 'スワイプ' }, { value: 'move', label: '並べ替え' }]} />
        <p>最後の操作: {log}</p>
      </div>
      <List>
        <List.Section header="受信箱" onMove={mode === 'move' ? (from, to) => { setMails(move(mails, from, to)); setLog(`${from}→${to}`); } : undefined}>
          {mails.map((mail, i) => (
            <List.Row
              key={mail}
              leading={<Avatar name={mail} />}
              // Rows of different heights.
              subtitle={i % 3 === 0 ? '本文のはじめの行' : undefined}
              onPress={() => setLog(`${mail}を開く`)}
              actions={[
                {
                  title: '削除',
                  destructive: true,
                  // One takes a while, as with a server.
                  onPress: () => mail === 'メール6' ? new Promise((done) => setTimeout(done, 600)).then(() => remove(mail)) : remove(mail),
                },
                { title: '確認', color: '#ff9500', onPress: async () => { if (await alert({ title: `${mail}を消しますか`, buttons: [{ id: 'no', title: 'いいえ', style: 'cancel' }, { id: 'yes', title: 'はい' }] }) === 'yes') remove(mail); } },
              ]}
            >
              {mail}
            </List.Row>
          ))}
        </List.Section>
      </List>
    </>
  );
}
