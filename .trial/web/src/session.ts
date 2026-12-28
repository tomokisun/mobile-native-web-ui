import { getAccessToken, useAppState, useNative } from '@mnwui/react';

export const isLoggedIn = async () => (await getAccessToken()) !== undefined;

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
