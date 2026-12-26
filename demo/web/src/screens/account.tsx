import { useEffect, useState } from 'react';
import { appState, defineScreen, getAccessToken, List, useAppState, useNative } from '@mnwui/react';
import { bundleVersion } from 'virtual:mnwui/screens';

export default defineScreen({
  route: '/account',
  presentation: 'tab-root',
  options: { title: 'アカウント', largeTitle: true },
  component: Account,
});

function Account() {
  const native = useNative();
  const [cart] = useAppState('cart.count', 0);
  const [loggedIn] = useAppState('session.loggedIn', false);
  const [token, setToken] = useState('');
  const [saved, setSaved] = useState<string>();
  useEffect(() => { void native.storage.get('secret').then(setSaved); }, [native]);
  const save = async () => {
    await native.storage.set('secret', '合言葉');
    setSaved(await native.storage.get('secret'));
  };
  const login = async () => { await appState.set('session.loggedIn', await native.login()); };
  const logout = async () => {
    await native.logout();
    await appState.set('session.loggedIn', null);
  };

  return (
    <List>
      <List.Row>{`カート ${cart}点`}</List.Row>
      <List.Row>{loggedIn ? 'ログイン中' : 'ログアウト中'}</List.Row>
      {loggedIn
        ? <List.Row onPress={() => void logout()}>ログアウト</List.Row>
        : <List.Row onPress={() => void login()}>ログイン</List.Row>}
      <List.Row detail={token} onPress={async () => setToken((await getAccessToken()) ? '取得できました' : '取得できません')}>アクセストークン</List.Row>
      <List.Row detail={saved ?? 'なし'} onPress={() => void save()}>安全な保存</List.Row>
      <List.Row detail={bundleVersion}>バンドル</List.Row>
    </List>
  );
}
