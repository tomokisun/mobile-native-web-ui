import { ScreenRouterProvider } from '@mnwui/adapters/tanstack-router';
import { defineScreen } from '@mnwui/react';
import { Link, Outlet, createRootRoute, createRoute, createRouter, redirect, useRouter } from '@tanstack/react-router';

const root = createRootRoute({ component: Outlet });
const home = createRoute({ getParentRoute: () => root, path: '/tsr', validateSearch: (s: Record<string, unknown>) => ({ tab: s.tab as string | undefined }), component: Home });
const item = createRoute({ getParentRoute: () => root, path: '/tsr/items/$id', loader: ({ params }) => `item ${params.id}`, component: Item });
const old = createRoute({ getParentRoute: () => root, path: '/tsr/old', beforeLoad: () => { throw redirect({ to: '/tsr/items/$id', params: { id: '9' } }); } });
const router = createRouter({ routeTree: root.addChildren([home, item, old]) });
export default defineScreen({ route: '/tsr/*', component: () => <ScreenRouterProvider router={router} /> });

function Home() { const { tab } = home.useSearch(); const navigate = home.useNavigate();
  return <div><p>tab {tab ?? 'none'}</p><Link to="/tsr/items/$id" params={{ id: '3' }}>item</Link><button onClick={() => void navigate({ search: { tab: 'two' } })}>tab two</button></div>; }
function Item() { const { history } = useRouter(); return <div><p>{item.useLoaderData()}</p><button onClick={() => history.back()}>back</button></div>; }
