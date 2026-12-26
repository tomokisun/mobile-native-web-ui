import { defineScreen, invalidateQueries, useNative, useNavigation, useScreenOptions, useScreenState } from '@mnwui/react';
import { useState } from 'react';
import { api } from '../api';

export default defineScreen({
  route: '/memos/new',
  presentation: 'modal',
  options: { title: '新しいメモ' },
  component: NewMemo,
});

function NewMemo() {
  const nav = useNavigation();
  const native = useNative();
  const [title, setTitle] = useScreenState('title', '');
  const [body, setBody] = useScreenState('body', '');
  const [saved, setSaved] = useState(false);

  const save = async () => {
    setSaved(true);
    await api.addMemo(title, body);
    await invalidateQueries(['memos']);
    await nav.dismiss(title);
  };
  const confirmDiscard = async () => {
    const answer = await native.alert({
      title: '入力を破棄しますか？',
      buttons: [{ id: 'keep', title: '編集を続ける', style: 'cancel' }, { id: 'discard', title: '破棄', style: 'destructive' }],
    });
    return answer === 'discard';
  };
  const dirty = !saved && (title !== '' || body !== '');
  useScreenOptions({
    leftButtons: [{ id: 'close', title: '閉じる', onPress: async () => { if (!dirty || await confirmDiscard()) void nav.dismiss(); } }],
    rightButtons: [{ id: 'save', title: '保存', style: 'prominent', disabled: title === '', onPress: save }],
    onBack: dirty ? confirmDiscard : undefined,
  });

  return (
    <div className="page">
      <input className="field" aria-label="タイトル" placeholder="タイトル" value={title} onChange={(e) => setTitle(e.target.value)} />
      <textarea className="field" aria-label="本文" placeholder="本文" rows={6} value={body} onChange={(e) => setBody(e.target.value)} />
    </div>
  );
}
