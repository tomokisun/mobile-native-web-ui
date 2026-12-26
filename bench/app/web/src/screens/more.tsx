import { List, defineScreen } from '@mnwui/react';

export default defineScreen({ route: '/more', presentation: 'tab-root', options: { title: 'その他' }, component: More });

function More() {
  return <List>{Array.from({ length: 200 }, (_, i) => <List.Row key={i} to={`/items/${i}`}>項目 {i}</List.Row>)}</List>;
}
