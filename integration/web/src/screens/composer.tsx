import { defineScreen, TextField } from '@mnwui/react';
import { useState } from 'react';

/** A chat: a long page with a text field that stays at its bottom, above the keyboard too. */
export default defineScreen({
  route: '/composer',
  options: { title: 'チャット', tabBarHidden: true },
  component: () => {
    const [text, setText] = useState('');
    return (
      <main>
        {Array.from({ length: 60 }, (_, i) => <p key={i}>{`${i + 1}行目`}</p>)}
        <div id="bar" style={{ position: 'sticky', bottom: 'var(--mnwui-bottom-inset)', background: 'Canvas' }}>
          <TextField label="メッセージ" name="message" value={text} onChange={setText} />
        </div>
      </main>
    );
  },
});
