import { List, VirtualRows, defineScreen } from '@mnwui/react';
import { color, longRows } from '../../../content/content.ts';
import { Avatar, Band } from '../marks.tsx';

export default defineScreen({ route: '/long', preload: true, options: { title: '長い一覧' }, component: Long });

type Row = (typeof longRows)[number];
const draw = (row: Row) => <List.Row key={row.id} to="/detail" leading={<Avatar color={color.avatar} />} subtitle={row.subtitle}>{row.title}</List.Row>;

/** `VirtualRows` is what the SDK documents for long lists. The `sdk-list` app has all rows in the page instead. */
function Long() {
  return (
    <>
      <Band color={color.opened} />
      <List>{import.meta.env.VITE_ALL_ROWS ? longRows.map(draw) : <VirtualRows items={longRows} keyOf={(row) => row.id}>{draw}</VirtualRows>}</List>
    </>
  );
}
