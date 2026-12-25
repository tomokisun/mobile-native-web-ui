import { useState } from 'react';
import { call } from '@mnwui/bridge';
import { defineScreen, List, supports } from '@mnwui/react';

export default defineScreen({
  route: '/lab/bridge',
  presentation: 'push',
  options: { title: 'ブリッジ' },
  component: LabBridge,
});

type Capability = Parameters<typeof supports>[0];

function LabBridge() {
  const [error, setError] = useState('未実行');
  // A method the contract does not have, as a newer bundle would call on an older shell.
  const callMissing = () => (call as (module: string, method: string, params: object) => Promise<unknown>)('nothing', 'here', {}).then(
    () => setError('成功'),
    (e: { code?: string }) => setError(`エラー ${e.code}`),
  );
  const answer = (name: string, version?: number) => (supports(name as Capability, version) ? 'あり' : 'なし');
  return (
    <>
      <p role="status" className="result">{error}</p>
      <List>
        <List.Row onPress={callMissing}>存在しないメソッドを呼ぶ</List.Row>
        <List.Row>日付ピッカー {answer('ui.datePicker')}</List.Row>
        <List.Row>日付ピッカー v99 {answer('ui.datePicker', 99)}</List.Row>
        <List.Row>未知の機能 {answer('ui.hologram')}</List.Row>
      </List>
    </>
  );
}
