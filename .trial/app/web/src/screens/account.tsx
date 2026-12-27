import { List, defineScreen, useLoaderData, useWaitingWrites } from '@mnwui/react';
import { isLoggedIn, useSession } from '../session';

const loader = () => isLoggedIn();

export default defineScreen({ route: '/account', presentation: 'tab-root', options: { title: 'アカウント' }, loader, component: Account });

function Account() {
  const { loggedIn, login, logout } = useSession(useLoaderData<typeof loader>());
  const waiting = useWaitingWrites();
  return (
    <List><List.Section footer={waiting.length ? `送信待ちが${waiting.length}件あります` : undefined}>
      {loggedIn
        ? <List.Row destructive onPress={() => void logout()}>ログアウト</List.Row>
        : <List.Row onPress={() => void login()}>ログイン</List.Row>}
    </List.Section></List>
  );
}
