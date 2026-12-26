import { List, Switch, appState, defineScreen, useAppState, useNative } from '@mnwui/react';
import { db } from '../db.ts';
import { ROOMS } from '../rooms.ts';

export default defineScreen({
  route: '/settings',
  presentation: 'tab-root',
  options: { title: '設定' },
  component: Settings,
});

function Settings() {
  const native = useNative();
  const [vibrates, setVibrates] = useAppState('vibrates', true);
  const clear = async () => {
    const choice = await native.alert({
      title: 'この端末の履歴を消しますか?',
      buttons: [{ id: 'cancel', title: 'キャンセル', style: 'cancel' }, { id: 'clear', title: '消す', style: 'destructive' }],
    });
    if (choice !== 'clear') return;
    await (await db).clear('messages');
    await (await db).delete('values', ROOMS);
    await appState.set(ROOMS, null);
    void native.toast('消しました');
  };
  return (
    <List>
      <List.Section>
        <List.Row accessory={<Switch label="送信時の振動" checked={vibrates} onChange={(on) => void setVibrates(on)} />}>送信時の振動</List.Row>
      </List.Section>
      <List.Section>
        <List.Row destructive onPress={() => void clear()}>この端末の履歴を消す</List.Row>
      </List.Section>
    </List>
  );
}
