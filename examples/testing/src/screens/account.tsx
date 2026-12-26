import { Button, EmptyState, defineScreen, getAccessToken, useLoaderData, useNative } from '@mnwui/react';
import { useState } from 'react';
import { api } from '../api';

const loader = async () => (await getAccessToken() ? (await api.me()).name : undefined);

export default defineScreen({ route: '/account', presentation: 'tab-root', options: { title: 'アカウント' }, loader, component: Account });

function Account() {
  const native = useNative();
  const [name, setName] = useState(useLoaderData<typeof loader>());

  const login = async () => { if (await native.login()) setName((await api.me()).name); };
  const logout = async () => { await native.logout(); setName(undefined); };
  return name
    ? <EmptyState title={`${name}さん`} action={<Button onClick={logout}>ログアウト</Button>} />
    : <EmptyState title="ログインしていません" action={<Button onClick={login}>ログイン</Button>} />;
}
