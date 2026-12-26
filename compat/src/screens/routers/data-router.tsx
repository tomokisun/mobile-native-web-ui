import { ScreenRouterProvider } from '@mnwui/adapters/react-router';
import { defineScreen } from '@mnwui/react';
import { Form, Link, Outlet, redirect, useLoaderData, useNavigate, type RouteObject } from 'react-router-dom';

const routes: RouteObject[] = [{
  path: '/data-router', element: <Outlet />, children: [
    { index: true, loader: ({ request }) => new URL(request.url).search || 'no query', Component: Home },
    { path: 'items', element: <Outlet />, children: [
      { path: ':id', loader: ({ params }) => `item ${params.id}`, Component: Item },
      { path: 'new', loader: () => 'new', action: async ({ request }) => redirect(`/data-router/items/${(await request.formData()).get('name')}`), Component: New },
    ] },
    { path: 'private', loader: () => redirect('/data-router/items/login'), element: null },
  ],
}];
export default defineScreen({ route: '/data-router/*', component: () => <ScreenRouterProvider routes={routes} /> });

function Home() { return <div><p>home {useLoaderData()}</p><Link to="items/5">item</Link><Link to="?q=1">query</Link><Link to="items/new">new</Link></div>; }
function Item() { const navigate = useNavigate(); return <div><p>{useLoaderData()}</p><Link to="../new">sibling</Link><button onClick={() => navigate(-1)}>back</button></div>; }
function New() { return <Form method="post"><input name="name" aria-label="name" /><button>create</button></Form>; }
