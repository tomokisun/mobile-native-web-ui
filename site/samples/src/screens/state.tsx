import { Button, List, defineScreen, useScreenState } from '@mnwui/react';
import { useState } from 'react';

export default defineScreen({
  route: '/state',
  options: { title: '状態の保存' },
  component: StateSample,
});

function StateSample() {
  const [kept, setKept] = useScreenState('count', 0);
  const [lost, setLost] = useState(0);
  return (
    <>
      <List>
        <List.Section>
          <List.Row detail={kept}>useScreenState</List.Row>
          <List.Row detail={lost}>useState</List.Row>
        </List.Section>
      </List>
      <div className="page">
        <Button onClick={() => { setKept((n) => n + 1); setLost((n) => n + 1); }}>両方を1増やす</Button>
        <input className="field" name="note" aria-label="ひとこと" placeholder="nameのある入力欄" />
      </div>
    </>
  );
}
