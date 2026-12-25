import { useState } from 'react';
import { bridge, defineScreen, List, supports } from '@mnwui/react';

export default defineScreen({
  route: '/lab/bridge',
  presentation: 'push',
  options: { title: 'ブリッジ' },
  component: LabBridge,
});

function LabBridge() {
  const [error, setError] = useState('未実行');
  const callMissing = () => bridge.call('nothing', 'here', {}).then(
    () => setError('成功'),
    (e: { code: string }) => setError(e.code),
  );
  return (
    <>
      <p role="status" className="result">{error}</p>
      <List>
        <List.Row onPress={callMissing}>存在しないメソッドを呼ぶ</List.Row>
        <List.Row>日付ピッカー {supports('ui.datePicker', 1) ? 'あり' : 'なし'}</List.Row>
        <List.Row>日付ピッカー v99 {supports('ui.datePicker', 99) ? 'あり' : 'なし'}</List.Row>
        <List.Row>未知の機能 {supports('ui.hologram') ? 'あり' : 'なし'}</List.Row>
      </List>
    </>
  );
}
