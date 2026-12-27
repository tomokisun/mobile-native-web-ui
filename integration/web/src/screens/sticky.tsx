import { defineScreen } from '@mnwui/react';

/** A long page with a bar that stays at the bottom. */
export default defineScreen({
  route: '/sticky',
  options: { title: '長いページ', tabBarHidden: true },
  component: () => (
    <main>
      {Array.from({ length: 60 }, (_, i) => <p key={i}>{i + 1}行目</p>)}
      <button style={{ position: 'sticky', bottom: 'var(--mnwui-bottom-inset)', width: '100%', height: 48 }}>送信</button>
    </main>
  ),
});
