import { defineScreen, useNative, useNavigation, useRoute, useScreenOptions, useScreenState } from '@mnwui/react';
import { api } from '../api';

export default defineScreen({ route: '/items/:id/review', presentation: 'modal', options: { title: 'レビュー' }, component: ReviewForm });

function ReviewForm() {
  const { params } = useRoute<{ id: string }>();
  const nav = useNavigation();
  const native = useNative();
  const [text, setText] = useScreenState('text', '');

  useScreenOptions({
    rightButtons: [{
      id: 'send', title: '送る', style: 'prominent', disabled: text === '',
      onPress: async () => nav.dismiss({ ...await api.review(params.id, { stars: 5, text }) }),
    }],
    onBack: async () => text === '' || await native.alert({
      title: '書きかけのレビューを捨てますか',
      buttons: [{ id: 'keep', title: '続ける', style: 'cancel' }, { id: 'discard', title: '捨てる', style: 'destructive' }],
    }) === 'discard',
  });
  return <textarea aria-label="感想" rows={6} value={text} onChange={(event) => setText(event.target.value)} style={{ width: '100%' }} />;
}
