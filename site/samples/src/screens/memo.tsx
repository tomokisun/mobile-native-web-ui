import { defineScreen, invalidateQueries, query, useLoaderData, useNative, useNavigation, useRoute, useScreenOptions, type LoaderArgs } from '@mnwui/react';
import { api } from '../api';

const loader = ({ params }: LoaderArgs) => query(['memo', params.id], () => api.getMemo(params.id));

export default defineScreen({
  route: '/memos/:id',
  loader,
  component: MemoDetail,
});

function MemoDetail() {
  const memo = useLoaderData<typeof loader>();
  const { params } = useRoute<{ id: string }>();
  const nav = useNavigation();
  const native = useNative();

  const remove = async () => {
    const answer = await native.alert({
      title: 'このメモを削除しますか？',
      buttons: [{ id: 'cancel', title: 'キャンセル', style: 'cancel' }, { id: 'remove', title: '削除', style: 'destructive' }],
    });
    if (answer !== 'remove') return;
    await api.removeMemo(params.id);
    await invalidateQueries(['memos']);
    await nav.pop();
  };
  useScreenOptions({
    title: memo.title,
    rightButtons: [{ id: 'remove', systemIcon: 'trash', accessibilityLabel: '削除', onPress: remove }],
  });

  return <div className="page"><p className="body selectable">{memo.body}</p></div>;
}
