import { defineScreen, List, useLoaderData, type LoaderArgs } from '@mnwui/react';
import { api } from '../api';

const loader = ({ params, query }: LoaderArgs) => api.listReviews(Number(params.id), Number(query.get('delay') ?? 0));

export default defineScreen({
  route: '/items/:id/reviews',
  presentation: 'push',
  options: { title: 'レビュー' },
  loader,
  component: Reviews,
});

function Reviews() {
  const reviews = useLoaderData<typeof loader>();
  return <List>{reviews.map((r) => <List.Row key={r.id} detail={r.author}>{r.body}</List.Row>)}</List>;
}
