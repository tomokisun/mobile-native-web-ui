import { List, defineScreen } from '@mnwui/react';

export default defineScreen({ route: '/long', options: { title: '1,000行' }, component: Long });

function Long() {
  return <List>{Array.from({ length: 1000 }, (_, i) => <List.Row key={i} subtitle="補足の文" detail={`${i}`} to={`/items/${i}`}>アイテム {i}</List.Row>)}</List>;
}
