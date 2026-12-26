import { List, defineScreen } from '@mnwui/react';

export default defineScreen({ route: '/list', preload: true, options: { title: '一覧' }, component: Rows });

function Rows() {
  return <List>{Array.from({ length: 200 }, (_, i) => <List.Row key={i} detail={`${i * 100}円`} to={`/items/${i}`}>アイテム {i}</List.Row>)}</List>;
}
