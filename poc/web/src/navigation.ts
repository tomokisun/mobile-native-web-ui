import { call } from './bridge';

export function useNavigation() {
  return {
    push: (url: string) => call('navigation', 'push', { url, tappedAt: now() }),
  };
}

/** Epoch milliseconds, comparable with the native clock. */
export const now = () => performance.timeOrigin + performance.now();
