import { List, VirtualRows, defineScreen } from '@mnwui/react';

export default defineScreen({ route: '/rows', options: { title: '1,000行' }, component: Rows });

const items = Array.from({ length: 1000 }, (_, i) => i);

function Rows() {
  return <List><VirtualRows items={items} keyOf={(i) => i}>{(i) => <List.Row subtitle="補足の文" detail={`${i}`} to={`/items/${i}`}>アイテム {i}</List.Row>}</VirtualRows></List>;
}
