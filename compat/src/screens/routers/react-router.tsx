import { ScreenRouter } from '@mnwui/adapters/react-router';
import { defineScreen } from '@mnwui/react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';

/** The route tree of a web app, as it is. */
export default defineScreen({ route: '/rr/*', component: () => (
  <ScreenRouter>
    <Routes>
      <Route path="/rr"><Route index element={<Home />} /><Route path="old" element={<Navigate to="/rr/items/9" replace />} /><Route path="items/:id" element={<Item />} /></Route>
    </Routes>
  </ScreenRouter>
) });

function Home() {
  const [search, setSearch] = useSearchParams();
  const navigate = useNavigate();
  return <div><p>tab {search.get('tab') ?? 'none'}</p><Link to="items/3?from=home">item</Link>
    <button onClick={() => setSearch({ tab: 'two' })}>tab two</button><button onClick={() => navigate('/rr/items/4', { state: { note: 'hi' } })}>with state</button></div>;
}
function Item() {
  const navigate = useNavigate();
  const { state, search } = useLocation();
  return <div><p>item {useParams().id} {search} note {state?.note ?? 'none'}</p><button onClick={() => navigate(-1)}>back</button><Link to="..">up</Link></div>;
}
