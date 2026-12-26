import { defineScreen, useRoute, useScreenState } from '@mnwui/react';
import { Suspense, lazy, useId, useTransition, version } from 'react';
import { createPortal } from 'react-dom';
const Lazy = lazy(async () => { await new Promise((r) => setTimeout(r, 20)); return { default: () => <p>lazy ok</p> }; });
export default defineScreen({ route: '/plain/:id', component: () => {
  const { params, query } = useRoute();
  const [n, setN] = useScreenState('n', 0);
  const [, start] = useTransition();
  return <div><p>react {version}</p><p>id {params.id} tab {query.get('tab')}</p><p>location {location.pathname}</p>
    <button onClick={() => start(() => setN((v) => v + 1))}>count {n}</button><span id={useId()} />
    <Suspense fallback={<p>wait</p>}><Lazy /></Suspense>{createPortal(<p>portal ok</p>, document.body)}</div>;
} });
