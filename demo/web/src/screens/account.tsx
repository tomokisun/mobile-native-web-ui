import { useEffect, useState } from 'react';
import { defineScreen, List, useNative, useSession, useStore } from '@mnwui/react';

export default defineScreen({
  route: '/account',
  presentation: 'tab-root',
  options: { title: 'アカウント', largeTitle: true },
  component: Account,
});

function Account() {
  const { storage, app } = useNative();
  const session = useSession();
  const [cart] = useStore<number>('cart.count', 0);
  const [token, setToken] = useState('');
  const [saved, setSaved] = useState<string | null>(null);
  const [version, setVersion] = useState('');
  useEffect(() => {
    storage.get('secret').then(setSaved);
    app.getInfo().then((info) => setVersion(info.bundleVersion));
  }, []);
  const save = async () => {
    await storage.set('secret', '合言葉');
    setSaved(await storage.get('secret'));
  };

  return (
    <List>
      <List.Row>カート {cart}点</List.Row>
      <List.Row>{session.loggedIn ? 'ログイン中' : 'ログアウト中'}</List.Row>
      {session.loggedIn
        ? <List.Row onPress={() => session.logout()}>ログアウト</List.Row>
        : <List.Row onPress={() => session.login()}>ログイン</List.Row>}
      <List.Row detail={token} onPress={async () => setToken((await session.getAccessToken()) ? '取得できました' : '取得できません')}>アクセストークン</List.Row>
      <List.Row detail={saved ?? 'なし'} onPress={save}>安全な保存</List.Row>
      <List.Row detail={version}>バンドル</List.Row>
    </List>
  );
}
