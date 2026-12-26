import { useState } from 'react';
import { BridgeError, defineScreen, List, useNative } from '@mnwui/react';

export default defineScreen({
  route: '/lab/native',
  presentation: 'push',
  options: { title: 'ネイティブ機能' },
  component: LabNative,
});

const CHOICES = [{ id: 'a', title: '選択肢A' }, { id: 'b', title: '選択肢B' }];
const localDate = (d: Date) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('-');

function LabNative() {
  const native = useNative();
  const [result, setResult] = useState('未実行');
  const run = (action: () => Promise<unknown>) => async () => {
    try {
      setResult(`結果 ${(await action()) ?? 'なし'}`);
    } catch (e) {
      setResult(`エラー ${e instanceof BridgeError ? e.code : String(e)}`);
    }
  };

  const actions: [label: string, action: () => Promise<unknown>][] = [
    ['アラート', () => native.alert({ title: '確認', message: '続けますか？', buttons: [{ id: 'cancel', title: 'キャンセル', style: 'cancel' }, { id: 'ok', title: '続ける' }] })],
    ['アクションシート', () => native.actionSheet({ title: '選んでください', items: CHOICES })],
    ['メニュー', () => native.menu({ items: CHOICES })],
    ['日付ピッカー', async () => {
      const date = await native.datePicker({ mode: 'date', value: new Date(2026, 11, 25, 12) });
      return date && localDate(date);
    }],
    // Late enough for UI tests, which only look again once the tap has settled.
    ['トースト', async () => {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      await native.toast('保存しました');
    }],
    ['共有', () => native.share({ text: '共有する文' })],
    ['触覚', async () => { await native.haptics.impact('medium'); return '完了'; }],
    ['写真', async () => {
      const [image] = await native.pickImage({ source: 'library' });
      return image && (await fetch(image.url)).ok ? '写真を受け取りました' : undefined;
    }],
    ['位置情報', async () => { await native.getPosition(); return '位置を受け取りました'; }],
    ['通知の許可', () => native.requestPermission('notifications')],
    ['生体認証', () => native.authenticate('本人確認')],
  ];
  return (
    <>
      <p role="status" className="result">{result}</p>
      <List>{actions.map(([label, action]) => <List.Row key={label} onPress={() => void run(action)()}>{label}</List.Row>)}</List>
    </>
  );
}
