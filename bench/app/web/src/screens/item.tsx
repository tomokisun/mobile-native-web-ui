import { List, defineScreen, query, useLoaderData, useScreenOptions } from '@mnwui/react';

const loader = ({ params }: { params: Record<string, string> }) =>
  query(['item', params.id], async () => ({ name: `アイテム ${params.id}`, body: '詳細の本文'.repeat(40) }));

export default defineScreen({ route: '/items/:id', preload: true, options: { title: '詳細' }, loader, component: Item });

function Item() {
  const item = useLoaderData<typeof loader>();
  useScreenOptions({ title: item.name });
  return (
    <>
      <List>
        <List.Row accessory={<input name="memo" aria-label="メモ" />}>メモ</List.Row>
        <List.Row>{item.body}</List.Row>
      </List>
      {/* The Android host app looks for this colour to tell when the page is on screen. */}
      <div style={{ width: 48, height: 48, background: '#f0f' }} />
    </>
  );
}
