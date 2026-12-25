import { useState } from 'react';
import { Button, defineScreen, Link } from '@mnwui/react';

export default defineScreen({
  route: '/lab/text',
  presentation: 'push',
  options: { title: '文字とジェスチャー' },
  component: LabText,
});

function LabText() {
  const [taps, setTaps] = useState(0);
  return (
    <article className="page">
      <h1>選択できない見出し</h1>
      <Button onClick={() => setTaps(taps + 1)}>{`押した回数 ${taps}`}</Button>
      <p>選択できない段落です。</p>
      <p className="selectable">選択できる本文です。長押しすると選択できます。</p>
      <p><Link to="/items/1">商品1へのリンク</Link></p>
      <p style={{ overflowWrap: 'anywhere' }}>{'長い単語'.repeat(30)}</p>
    </article>
  );
}
