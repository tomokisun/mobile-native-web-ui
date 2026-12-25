import { defineScreen, useLoaderData } from '@mnwui/react';
import { api } from '../api';

export default defineScreen({
  route: '/lab/news',
  presentation: 'push',
  options: { title: 'お知らせ' },
  loader: () => api.getNews(),
  component: LabNews,
});

function LabNews() {
  return <article className="page"><p>{useLoaderData<string>()}</p></article>;
}
