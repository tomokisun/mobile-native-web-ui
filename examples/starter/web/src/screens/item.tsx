import { List, defineScreen, query, useLoaderData, useScreenOptions, type LoaderArgs } from '@mnwui/react';
import { api } from '../api';

const loader = ({ params }: LoaderArgs) => query(['item', params.id], () => api.getItem(params.id));

export default defineScreen({
  route: '/items/:id',
  preload: true,
  loader,
  component: Item,
});

function Item() {
  const item = useLoaderData<typeof loader>();
  useScreenOptions({ title: item.name });
  return (
    <List>
      <List.Section>
        <List.Row detail={`${item.price}円`}>価格</List.Row>
      </List.Section>
    </List>
  );
}
