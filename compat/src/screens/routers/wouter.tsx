import { ScreenRouter } from '@mnwui/adapters/wouter';
import { defineScreen } from '@mnwui/react';
import { Link, Route, Switch, useLocation, useSearch } from 'wouter';

export default defineScreen({ route: '/wouter/*', component: () => (
  <ScreenRouter><Switch><Route path="/wouter/items/:id">{({ id }) => <p>item {id}</p>}</Route><Route path="/wouter"><Home /></Route></Switch></ScreenRouter>
) });
function Home() { const [, go] = useLocation(); return <div><p>search {useSearch() || 'none'}</p><Link href="/wouter/items/3">item</Link><button onClick={() => go('/wouter?tab=two')}>tab two</button></div>; }
