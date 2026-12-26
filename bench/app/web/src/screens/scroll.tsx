import { List, defineScreen, mark } from '@mnwui/react';
import { useEffect } from 'react';

export default defineScreen({ route: '/scroll', options: { title: 'スクロール' }, component: Scroll });

const FRAME_MS = 1000 / 60;
const FRAMES = 240;

/** Scrolls 24 px a frame through 1,000 rows and reports how late the frames were. */
function Scroll() {
  useEffect(() => {
    let frame = 0, last = 0, late = 0, worst = 0;
    const step = (now: number) => {
      if (last > 0) {
        const extra = now - last - FRAME_MS;
        if (extra > FRAME_MS / 2) late += extra;
        worst = Math.max(worst, now - last);
      }
      last = now;
      if (++frame > FRAMES) return mark('scroll.done', { late, worst });
      scrollBy(0, 24);
      requestAnimationFrame(step);
    };
    // After the push animation.
    const start = setTimeout(() => requestAnimationFrame(step), 1000);
    return () => clearTimeout(start);
  }, []);
  return <List>{Array.from({ length: 1000 }, (_, i) => <List.Row key={i} subtitle="補足の文" detail={`${i}`} to={`/items/${i}`}>アイテム {i}</List.Row>)}</List>;
}
