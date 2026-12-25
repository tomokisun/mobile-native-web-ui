import { useState } from 'react';
import { defineScreen, List, useNative } from '@mnwui/react';

export default defineScreen({
  route: '/lab/native',
  presentation: 'push',
  options: { title: 'ネイティブ機能' },
  component: LabNative,
});

function LabNative() {
  const { ui, haptics, device } = useNative();
  const [result, setResult] = useState('未実行');
  const run = (action: () => Promise<unknown>) => async () => {
    try {
      setResult(JSON.stringify(await action()) ?? '完了');
    } catch (e) {
      setResult(`エラー ${(e as { code?: string }).code ?? e}`);
    }
  };
  const choices = [{ id: 'a', title: '選択肢A' }, { id: 'b', title: '選択肢B' }];

  return (
    <>
      <p role="status" className="result">{result}</p>
      <List>
        <List.Row onPress={run(() => ui.alert({ title: '確認', message: '続けますか？', buttons: [{ id: 'cancel', title: 'キャンセル', style: 'cancel' }, { id: 'ok', title: '続ける' }] }))}>アラート</List.Row>
        <List.Row onPress={run(() => ui.actionSheet({ title: '選んでください', options: choices }))}>アクションシート</List.Row>
        <List.Row onPress={run(() => ui.menu({ items: choices }))}>メニュー</List.Row>
        <List.Row onPress={run(() => ui.datePicker({ value: '2026-12-25' }))}>日付ピッカー</List.Row>
        <List.Row onPress={run(() => ui.toast({ message: '保存しました' }))}>トースト</List.Row>
        <List.Row onPress={run(() => device.share({ text: '共有する文' }))}>共有</List.Row>
        <List.Row onPress={run(() => haptics.impact('medium'))}>触覚</List.Row>
        <List.Row onPress={run(async () => ((await device.pickPhoto()) ? '写真を受け取りました' : null))}>写真</List.Row>
        <List.Row onPress={run(async () => { await device.getLocation(); return '位置を受け取りました'; })}>位置情報</List.Row>
        <List.Row onPress={run(() => device.requestNotificationPermission())}>通知の許可</List.Row>
        <List.Row onPress={run(() => device.authenticate({ reason: '本人確認' }))}>生体認証</List.Row>
      </List>
    </>
  );
}
