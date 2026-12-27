# ログイン

ログインの画面とトークンはネイティブが受け持ちます。Reactの画面は、ログインを始めて、結果に合わせて表示を変えます。

[アカウントの見本](../../site/samples/src/screens/account.tsx) [セッション](../../site/samples/src/session.ts)

## ログインしているか確かめる

ログインの状態は全画面でそろえるので、`useAppState()` に置きます。アプリを起動した直後はまだ値がないため、トークンの有無を最初の値にします。

<!-- site/samples/src/session.ts -->
```ts
import { getAccessToken, isNative, useAppState, useNative } from '@mnwui/react';

/** ブラウザではログインを試せないので、ログイン中として扱う。 */
export const isLoggedIn = async () => !isNative() || (await getAccessToken()) !== undefined;

export function useSession(initial: boolean) {
  const native = useNative();
  const [loggedIn, setLoggedIn] = useAppState('loggedIn', initial);
  return {
    loggedIn,
    login: async () => { if (await native.login()) await setLoggedIn(true); },
    logout: async () => {
      await native.logout();
      await setLoggedIn(false);
    },
  };
}
```

`native.login()` だけでは画面の表示は変わりません。ログアウトも同じです。続けて `loggedIn` を変えると、ほかのタブの画面もその場で変わります。

## ログインを促す

<!-- site/samples/src/screens/account.tsx -->
```tsx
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
```

## トークンを返す

トークンを返すのは、アプリの `Session` です。`accessToken()` がトークンのない `AccessToken()` を返すと、ログアウト中とみなします。[ひな形のコード](../getting-started.md#ログイン)は、トークンを端末に保存し、次に起動したときもログインしたままにします。

- `login()` の中で、認証サービスのSDKかアプリ内ブラウザを使ってログインの画面を出し、受け取ったトークンを保存します。
- 期限のあるトークンは、`AccessToken` の `expiresAt` に期限をミリ秒で入れます。切れる前に取り直します。
- `userID` と `userId` には利用者のIDを返します。ログインし直しても、[送信待ちの書き込み](offline.md#利用者が替わったとき)が残ります。

## ブラウザで試す

`npx vite` で開いたブラウザにはネイティブがないので、トークンもログインの画面もありません。`authFetch()` は `Authorization` を付けずに送り、APIは401を返します。開発用のトークンがあるなら、APIを呼ぶところで付けます。

```ts
const request: typeof authFetch = (input, init) => {
  if (isNative()) return authFetch(input, init);
  const headers = new Headers(init?.headers);
  headers.set('Authorization', `Bearer ${import.meta.env.VITE_DEV_TOKEN}`);
  return fetch(input, { ...init, headers });
};
```

`VITE_DEV_TOKEN` は `.env.development.local` に書きます。このファイルは `npx vite` だけが読むので、ビルドした画面には入りません。`mnwui new` で作ったアプリでは、`.gitignore` に入っています。
