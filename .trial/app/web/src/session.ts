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
