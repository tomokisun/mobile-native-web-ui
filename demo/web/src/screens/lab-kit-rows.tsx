import { defineScreen, List, SegmentedControl } from '@mnwui/react';
import { useState } from 'react';

export default defineScreen({ route: '/lab/kit-rows', presentation: 'push', options: { title: '行の操作' }, component: LabKitRows });

const MODES = [{ value: 'swipe', label: 'スワイプ' }, { value: 'order', label: '順番' }];

function LabKitRows() {
  const [mode, setMode] = useState('swipe');
  const [mails, setMails] = useState(() => Array.from({ length: 16 }, (_, i) => `メール${i + 1}`));
  const [last, setLast] = useState('操作なし');
  const remove = (mail: string) => { setMails((now) => now.filter((m) => m !== mail)); setLast(`${mail}を削除`); };
  const move = (from: number, to: number) => {
    const next = mails.toSpliced(from, 1);
    next.splice(to, 0, mails[from]);
    setMails(next);
    setLast(`${mails[from]}を${to + 1}番目へ`);
  };
  return (
    <>
      <div className="bar"><SegmentedControl label="操作" options={MODES} value={mode} onChange={setMode} /></div>
      <p className="result">{last}</p>
      <List>
        <List.Section onMove={mode === 'order' ? move : undefined}>
          {mails.map((mail) => (
            <List.Row key={mail} onPress={() => setLast(`${mail}を開く`)} actions={[{ title: '削除', destructive: true, onPress: () => remove(mail) }]}>{mail}</List.Row>
          ))}
        </List.Section>
      </List>
    </>
  );
}
