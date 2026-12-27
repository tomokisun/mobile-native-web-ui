import { defineScreen } from '@mnwui/react';
import { useEffect, useRef, useState } from 'react';

/** Tells how often its field got the focus. */
export default defineScreen({
  route: '/focus',
  options: { title: 'フォーカス' },
  component: () => {
    const field = useRef<HTMLInputElement>(null);
    const [focused, setFocused] = useState(0);
    const [pressed, setPressed] = useState(0);
    useEffect(() => {
      // React counts on `focusin`, which a page that becomes active again does not send.
      const count = () => setFocused((times) => times + 1);
      const { current } = field;
      current?.addEventListener('focus', count);
      return () => current?.removeEventListener('focus', count);
    }, []);
    return (
      <main style={{ minHeight: '100vh' }}>
        <input ref={field} name="memo" aria-label="memo" />
        <p>{`フォーカス${focused}回、ボタン${pressed}回`}</p>
        <button onClick={() => setPressed((times) => times + 1)}>押す</button>
      </main>
    );
  },
});
