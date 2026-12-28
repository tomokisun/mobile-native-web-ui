import { defineScreen, TextField, useRoute } from '@mnwui/react';
import { useState } from 'react';

/** A field at the very end of its page. With `?vh`, the page gets shorter when the keyboard takes room from it. */
export default defineScreen({
  route: '/end',
  options: { title: '下の欄' },
  component: () => {
    const { query } = useRoute();
    const [text, setText] = useState('');
    return (
      <main>
        <p style={{ height: 450 }}>最後の欄まで</p>
        <div style={{ height: query.has('vh') ? '60vh' : screen.height * 0.6 }} />
        <TextField label="最後の欄" name="last" value={text} onChange={setText} />
      </main>
    );
  },
});
