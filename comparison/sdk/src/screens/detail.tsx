import { List, defineScreen } from '@mnwui/react';
import { color, detailRows, detailText } from '../../../content/content.ts';
import { Band } from '../marks.tsx';

export default defineScreen({ route: '/detail', preload: true, options: { title: '詳細' }, component: Detail });

function Detail() {
  return (
    <>
      <Band color={color.opened} />
      <p style={{ margin: 16 }}>{detailText}</p>
      <List>{detailRows.map((row) => <List.Row key={row.id} detail={row.value}>{row.title}</List.Row>)}</List>
    </>
  );
}
