import { List, defineScreen, useNative, useScreenLifecycle } from '@mnwui/react';
import { useState } from 'react';

export default defineScreen({ route: '/notifications', options: { title: '通知' }, component: Notifications });

function Notifications() {
  const { notifications, requestPermission } = useNative();
  const [log, setLog] = useState('');
  useScreenLifecycle({
    onNotification: ({ id: _, ...rest }) => setLog(`received ${JSON.stringify(rest)}`),
    onNotificationOpen: ({ id: _, ...rest }) => setLog(`opened ${JSON.stringify(rest)}`),
  });
  const run = (task: () => Promise<unknown>) => async () => {
    try { setLog(`done ${JSON.stringify(await task())}`); } catch (error) { setLog(`failed ${(error as { code?: string }).code}`); }
  };
  return (
    <List>
      <List.Section><List.Row><span id="notification">{log}</span></List.Row></List.Section>
      <List.Section>
        <List.Row onPress={run(() => requestPermission('notifications'))}>許可</List.Row>
        <List.Row onPress={run(notifications.register)}>登録</List.Row>
        <List.Row onPress={run(() => notifications.setBadge(3))}>バッジ</List.Row>
        <List.Row onPress={run(async () => { await notifications.setBadge(0); await notifications.clear(); })}>消去</List.Row>
      </List.Section>
    </List>
  );
}
