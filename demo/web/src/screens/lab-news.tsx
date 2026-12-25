import { defineScreen, query, useLoaderData } from '@mnwui/react';
import { api } from '../api';

const loader = () => query(['news'], () => api.getNews());

export default defineScreen({
  route: '/lab/news',
  presentation: 'push',
  options: { title: 'お知らせ' },
  loader,
  component: LabNews,
});

function LabNews() {
  return <article className="page"><p>{useLoaderData<typeof loader>()}</p></article>;
}
