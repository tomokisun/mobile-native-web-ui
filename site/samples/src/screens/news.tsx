import { List, defineScreen, query, useLoaderData } from '@mnwui/react';
import { news } from '../news';

const loader = () => query(['news'], news.list);

export default defineScreen({
  route: '/news',
  options: { title: 'ニュース', pullToRefresh: true },
  loader,
  component: News,
});

function News() {
  const { updatedAt, articles } = useLoaderData<typeof loader>();
  return (
    <List>
      <List.Section footer={`${updatedAt} 更新`}>
        {articles.map((a) => <List.Row key={a.id} to={`/news/${a.id}`} detail={a.likes}>{a.title}</List.Row>)}
      </List.Section>
    </List>
  );
}
