import { defineScreen, useNavigation } from '@mnwui/react';

export default defineScreen({ route: '/short', options: { title: '短い画面' }, component: Short });

/** Fits the whole screen, but not what the bars leave of it. */
function Short() {
  const nav = useNavigation();
  return (
    <div style={{ height: screen.height - 40 }}>
      <button onClick={() => void nav.push('/items/1')}>次へ</button>
    </div>
  );
}
