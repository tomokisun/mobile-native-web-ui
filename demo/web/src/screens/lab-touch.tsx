import { useEffect, useState } from 'react';
import { defineScreen, List } from '@mnwui/react';

export default defineScreen({
  route: '/lab/touch',
  presentation: 'push',
  options: { title: 'タッチの位置', largeTitle: true },
  component: LabTouch,
});

const rowOf = (node: Element | null) => node?.closest('button')?.textContent ?? 'なし';

/** Compares the row under the finger with the row that WebKit or Chromium shows as pressed. */
function LabTouch() {
  const [result, setResult] = useState('');
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const onTouch = (e: TouchEvent) => {
      const { clientX, clientY, pageY } = e.touches[0];
      const target = rowOf(e.target as Element);
      const at = rowOf(document.elementFromPoint(clientX, clientY));
      clearTimeout(timer);
      timer = setTimeout(() => {
        const active = rowOf([...document.querySelectorAll(':active')].at(-1) ?? null);
        const numbers = [clientY, pageY, scrollY, visualViewport?.offsetTop ?? 0, visualViewport?.pageTop ?? 0].map(Math.round);
        setResult(`対象=${target} 座標=${at} 押下=${active} clientY,pageY,scrollY,offsetTop,pageTop=${numbers.join(',')}`);
      }, 50);
    };
    document.addEventListener('touchstart', onTouch, { passive: true });
    return () => {
      clearTimeout(timer);
      document.removeEventListener('touchstart', onTouch);
    };
  }, []);
  return (
    <>
      <List>{Array.from({ length: 40 }, (_, i) => <List.Row key={i} onPress={() => {}}>{`行${i + 1}`}</List.Row>)}</List>
      <p role="status">{result}</p>
    </>
  );
}
