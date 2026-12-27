import { defineScreen, useRoute } from '@mnwui/react';
import { useEffect, useRef, useState } from 'react';

const wide = { width: 1200, height: 80, background: 'linear-gradient(90deg, #8cf, #fc8)' };

/** Controls that move sideways, on a screen that a swipe from anywhere closes. */
export default defineScreen({
  route: '/pan',
  options: { title: '横の操作' },
  component: () => {
    // `?raw` hides the touches from the SDK, to see what iOS does on its own.
    const isRaw = useRoute().query.has('raw');
    useEffect(() => {
      if (isRaw) addEventListener('touchstart', (event) => event.stopPropagation(), true);
    }, [isRaw]);
    const list = useRef<HTMLDivElement>(null);
    useEffect(() => list.current!.scrollTo(600, 0), []);
    const [value, setValue] = useState('10');
    const [moved, setMoved] = useState(0);
    const [left, setLeft] = useState(0);
    return (
      <main style={{ padding: 16, display: 'grid', gap: 32 }}>
        <input type="range" aria-label="音量" value={value} onChange={(e) => setValue(e.target.value)} style={{ width: '100%', height: 44 }} />
        <div aria-label="横の一覧" role="group" style={{ overflowX: 'auto' }} ref={list} onScroll={(e) => setLeft(e.currentTarget.scrollLeft)}>
          <div style={wide}>横の一覧</div>
        </div>
        <div data-mnwui-pan-x="" role="button" style={{ height: 80, background: '#cdf', touchAction: 'pan-y' }} onTouchMove={(e) => setMoved(Math.round(e.touches[0].clientX))}>つまみ</div>
        <div role="button" style={{ height: 80 }}>余白</div>
        <p>{`音量${value} 移動${moved} 位置${Math.round(left)}`}</p>
      </main>
    );
  },
});
