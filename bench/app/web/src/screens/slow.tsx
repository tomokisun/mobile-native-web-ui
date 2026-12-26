import { defineScreen, query, useLoaderData } from '@mnwui/react';

const loader = ({ params }: { params: Record<string, string> }) =>
  query(['slow', params.id], () => new Promise<string>((resolve) => { setTimeout(resolve, 150, `遅い画面 ${params.id}`); }));

/** Its data takes as long as a quick answer from a server. */
export default defineScreen({ route: '/slow/:id', preload: true, options: { title: '遅い画面' }, loader, component: Slow });

function Slow() {
  return <p>{useLoaderData<typeof loader>()}</p>;
}
