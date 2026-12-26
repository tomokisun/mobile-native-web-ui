import { EmptyState, List, defineScreen, query, useLoaderData, useNative, useNavigation, useScreenOptions } from '@mnwui/react';
import { api } from '../api';

const loader = () => query(['memos'], api.listMemos);

export default defineScreen({
  route: '/',
  presentation: 'tab-root',
  options: { title: 'メモ', largeTitle: true },
  loader,
  component: Memos,
});

function Memos() {
  const memos = useLoaderData<typeof loader>();
  const nav = useNavigation();
  const native = useNative();

  const add = async () => {
    const title = await nav.present<string>('/memos/new');
    if (title) void native.toast(`「${title}」を追加しました`);
  };
  useScreenOptions({
    rightButtons: [{ id: 'add', systemIcon: 'plus', accessibilityLabel: '追加', onPress: add }],
  });

  if (memos.length === 0) return <EmptyState title="メモはありません" />;
  return (
    <List>
      <List.Section>
        {memos.map((memo) => <List.Row key={memo.id} to={`/memos/${memo.id}`}>{memo.title}</List.Row>)}
      </List.Section>
    </List>
  );
}
