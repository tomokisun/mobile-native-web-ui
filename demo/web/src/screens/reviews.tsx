import { defineScreen, List, useLoaderData } from '@mnwui/react';
import { api, type Review } from '../api';

export default defineScreen({
  route: '/items/:id/reviews',
  presentation: 'push',
  options: { title: 'レビュー' },
  loader: ({ params, search }) => api.listReviews(Number(params.id), Number(search.delay ?? 0)),
  component: Reviews,
});

function Reviews() {
  const reviews = useLoaderData<Review[]>();
  return <List>{reviews.map((r) => <List.Row key={r.id} detail={r.author}>{r.body}</List.Row>)}</List>;
}
