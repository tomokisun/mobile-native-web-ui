import { defineScreen, useNavigation } from '@mnwui/react';

export default defineScreen({ route: '/article', options: { title: '記事' }, component: Article });

/** Paragraphs of different lengths, so the page has another height at every width. */
function Article() {
  const nav = useNavigation();
  return (
    <>
      <button onClick={() => void nav.push('/items/1')}>次へ</button>
      {Array.from({ length: 80 }, (_, i) => (
        <p key={i} id={`p${i}`} style={{ margin: 0, padding: 10 }}>{i} {'幅が変わると折り返しも変わる文章です。'.repeat(3 + (i % 9))}</p>
      ))}
    </>
  );
}
