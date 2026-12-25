import { defineScreen, query, useLoaderData, useScreenOptions } from '@mnwui/react';

const loader = ({ params }: { params: Record<string, string> }) =>
  query(['item', params.id], async () => ({ name: `アイテム ${params.id}` }));

const item = defineScreen({
  route: '/items/:id',
  options: { rightButtons: [{ id: 'share', systemIcon: 'square.and.arrow.up' }] },
  preload: true,
  loader,
  component: Item,
});
export default item;

function Item() {
  const { name } = useLoaderData<typeof loader>();
  useScreenOptions({ title: name });
  return <h1>{name}</h1>;
}
