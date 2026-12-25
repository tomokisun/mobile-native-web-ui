import { List, defineScreen } from '@mnwui/react';

export default defineScreen({ route: '/', presentation: 'tab-root', options: { title: 'ベンチ' }, component: Home });

function Home() {
  return <List>{Array.from({ length: 200 }, (_, i) => <List.Row key={i} to={`/items/${i}`}>アイテム {i}</List.Row>)}</List>;
}
