import { useState } from 'react';
import { defineScreen, SegmentedControl, useNative, useNavigation, useScreenOptions } from '@mnwui/react';

export default defineScreen({
  route: '/items/:id/review',
  presentation: 'modal',
  options: { title: '評価' },
  component: ReviewForm,
});

function ReviewForm() {
  const nav = useNavigation();
  const native = useNative();
  const [rating, setRating] = useState('3');
  const [comment, setComment] = useState('');
  const [sent, setSent] = useState(false);

  const confirmDiscard = async () =>
    (await native.alert({
      title: '入力を破棄しますか？',
      buttons: [{ id: 'keep', title: '編集を続ける', style: 'cancel' }, { id: 'discard', title: '破棄', style: 'destructive' }],
    })) === 'discard';

  const close = async () => { if (comment === '' || await confirmDiscard()) await nav.dismiss(); };

  useScreenOptions({
    leftButtons: [{ id: 'close', title: '閉じる', onPress: () => void close() }],
    rightButtons: [{ id: 'send', title: '送信', style: 'prominent', disabled: comment === '', onPress: () => { setSent(true); void nav.dismiss({ rating }); } }],
    onBack: comment === '' || sent ? undefined : confirmDiscard,
  });

  return (
    <form className="page" onSubmit={(e) => e.preventDefault()}>
      <SegmentedControl label="点数" options={['1', '2', '3', '4', '5'].map((n) => ({ value: n, label: `${n}点` }))} value={rating} onChange={setRating} />
      <textarea name="comment" aria-label="コメント" placeholder="コメント" rows={5} value={comment} onChange={(e) => setComment(e.target.value)} />
    </form>
  );
}
