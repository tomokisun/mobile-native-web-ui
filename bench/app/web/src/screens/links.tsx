import { List, defineScreen, mark, useAppState } from '@mnwui/react';
import { useEffect } from 'react';

export default defineScreen({ route: '/links', options: { title: 'リンク' }, component: Links });

/** The host sets `touch`, and the page taps that row the way a finger does: down, 90 ms, up. */
function Links() {
  const [touch] = useAppState('touch', -1);
  useEffect(() => {
    const row = document.querySelectorAll('button')[touch];
    if (!row) return;
    row.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    setTimeout(() => {
      mark('touch.up');
      row.click();
    }, 90);
  }, [touch]);
  return <List>{Array.from({ length: 10 }, (_, i) => <List.Row key={i} to={`/slow/${i}`}>遅い画面 {i}</List.Row>)}</List>;
}
