import { List, defineScreen, useLoaderData } from '@mnwui/react';
import { isLoggedIn, useSession } from '../session';

const loader = () => isLoggedIn();

export default defineScreen({
  route: '/account',
  options: { title: 'アカウント' },
  loader,
  component: Account,
});

function Account() {
  const { loggedIn, login, logout } = useSession(useLoaderData<typeof loader>());
  return (
    <List>
      <List.Section footer={loggedIn ? 'ログイン中です' : 'ログインすると注文を見られます'}>
        {loggedIn
          ? <List.Row destructive onPress={() => void logout()}>ログアウト</List.Row>
          : <List.Row onPress={() => void login()}>ログイン</List.Row>}
      </List.Section>
    </List>
  );
}
