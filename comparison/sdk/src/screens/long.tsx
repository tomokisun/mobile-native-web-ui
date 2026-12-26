import { List, defineScreen } from '@mnwui/react';
import { color, longRows } from '../../../content/content.ts';
import { Avatar, Band } from '../marks.tsx';

export default defineScreen({ route: '/long', preload: true, options: { title: '長い一覧' }, component: Long });

function Long() {
  return (
    <>
      <Band color={color.opened} />
      <List>{longRows.map((row) => <List.Row key={row.id} to="/detail" leading={<Avatar color={color.avatar} />} subtitle={row.subtitle}>{row.title}</List.Row>)}</List>
    </>
  );
}
