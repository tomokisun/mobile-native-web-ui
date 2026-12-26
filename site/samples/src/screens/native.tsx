import { List, defineScreen, useNative } from '@mnwui/react';
import { useState } from 'react';

export default defineScreen({
  route: '/native',
  options: { title: 'ネイティブの機能' },
  component: NativeSample,
});

function NativeSample() {
  const native = useNative();
  const [result, setResult] = useState('');
  const show = (value: unknown) => setResult(value === undefined ? 'キャンセル' : String(value));

  const alert = async () => show(await native.alert({
    title: '下書きを保存しますか？',
    buttons: [{ id: 'discard', title: '保存しない', style: 'destructive' }, { id: 'save', title: '保存' }],
  }));
  const actionSheet = async () => show(await native.actionSheet({
    title: '写真',
    items: [{ id: 'camera', title: '写真を撮る' }, { id: 'library', title: 'ライブラリから選ぶ' }],
  }));
  const datePicker = async () => {
    const date = await native.datePicker({ mode: 'date', title: '日付', value: new Date() });
    show(date?.toLocaleDateString('ja-JP'));
  };
  const share = async () => show(await native.share({ title: '図書館', url: 'https://example.com' }));
  const authenticate = async () => show(await native.authenticate('残高を表示します'));
  const position = async () => {
    try {
      const { latitude, longitude } = await native.getPosition();
      show(`${latitude}, ${longitude}`);
    } catch {
      show('許可されていません');
    }
  };

  return (
    <List>
      <List.Section footer={result && `結果: ${result}`}>
        <List.Row onPress={alert}>アラート</List.Row>
        <List.Row onPress={actionSheet}>アクションシート</List.Row>
        <List.Row onPress={datePicker}>日付を選ぶ</List.Row>
        <List.Row onPress={() => void native.toast('保存しました')}>トースト</List.Row>
        <List.Row onPress={() => void native.haptics.notification('success')}>触覚</List.Row>
        <List.Row onPress={share}>共有</List.Row>
        <List.Row onPress={authenticate}>本人確認</List.Row>
        <List.Row onPress={position}>現在地</List.Row>
      </List.Section>
    </List>
  );
}
