import { List, defineScreen } from '@mnwui/react';
import { color, homeRows } from '../../../content/content.ts';
import { Avatar, Band } from '../marks.tsx';

export default defineScreen({ route: '/', presentation: 'tab-root', options: { title: 'ホーム' }, component: Home });

function Home() {
  return (
    <>
      <Band color={color.home} />
      <List>
        <List.Row to="/detail" leading={<Avatar color={color.toDetail} />} subtitle="補足の文">詳細</List.Row>
        <List.Row to="/long" leading={<Avatar color={color.toLong} />} subtitle="補足の文">長い一覧</List.Row>
        {homeRows.map((row) => <List.Row key={row.id} to="/detail" leading={<Avatar color="#ccc" />} subtitle={row.subtitle}>{row.title}</List.Row>)}
      </List>
    </>
  );
}
