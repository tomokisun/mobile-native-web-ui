import { defineScreen, useLoaderData } from '@mnwui/react';

/** Waits for `delay` ms, or with `delay=hold` until a test sets `window.released`. */
const loader = async ({ query }: { query: URLSearchParams }) => {
  const delay = query.get('delay') ?? '1000';
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  if (delay !== 'hold') await wait(Number(delay));
  else while (!('released' in window)) await wait(50);
  return 'done';
};

export default defineScreen({ route: '/slow', options: { title: '遅い画面' }, loader, component: () => <p id="slow">{useLoaderData<typeof loader>()}</p> });
