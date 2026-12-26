import { Button, defineScreen, invalidateQueries, query, useLoaderData, useMutation, useRoute, useScreenOptions, type LoaderArgs } from '@mnwui/react';
import { news } from '../news';

const loader = ({ params }: LoaderArgs) => query(['news', params.id], () => news.get(params.id));

export default defineScreen({
  route: '/news/:id',
  options: { title: '記事' },
  loader,
  component: Article,
  skeleton: ArticleSkeleton,
});

function Article() {
  const article = useLoaderData<typeof loader>();
  const { params } = useRoute<{ id: string }>();
  const like = useMutation({
    mutationFn: () => news.like(params.id),
    onSuccess: () => invalidateQueries(['news']),
  });
  useScreenOptions({ title: article.title });
  return (
    <div className="page">
      <p className="body selectable">{article.body}</p>
      <Button variant="tinted" disabled={like.isPending} onClick={() => like.mutate()}>いいね {article.likes}</Button>
    </div>
  );
}

function ArticleSkeleton() {
  return <div className="page"><div className="bone" /><div className="bone" /><div className="bone" /></div>;
}
