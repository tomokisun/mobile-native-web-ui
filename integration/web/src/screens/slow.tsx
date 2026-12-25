import { defineScreen, useLoaderData } from '@mnwui/react';

const loader = ({ query }: { query: URLSearchParams }) =>
  new Promise<string>((resolve) => setTimeout(() => resolve('done'), Number(query.get('delay') ?? 1000)));

export default defineScreen({ route: '/slow', options: { title: '遅い画面' }, loader, component: () => <p id="slow">{useLoaderData<typeof loader>()}</p> });
