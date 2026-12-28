import { defineScreen } from '@mnwui/react';
import { useState } from 'react';

/** Keeps a bar at its bottom, as a chat does. */
export default defineScreen({
  route: '/bottom',
  options: { title: '下端の欄', tabBarHidden: true },
  component: () => {
    const [first] = useState(innerHeight);
    return (
      <main style={{ display: 'flex', flexDirection: 'column', minHeight: 'calc(100dvh - env(safe-area-inset-bottom))' }}>
        <p id="first" style={{ flex: 1 }}>{first}</p>
        <button id="bar" style={{ position: 'sticky', bottom: 0 }}>送信</button>
      </main>
    );
  },
});
