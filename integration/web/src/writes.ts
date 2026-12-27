import { appState, defineWrite, invalidateQueries } from '@mnwui/react';

/** Stands in for a server that cannot always be reached. */
export function server<T>(answer: () => T): T {
  if (!appState.get('reachable')) throw new TypeError('Failed to fetch');
  return answer();
}

export const note = defineWrite<string>({
  name: 'note',
  send: async (text) => server(() => appState.set('notes', [...(appState.get<string[]>('notes') ?? []), text])),
  onSent: () => invalidateQueries(['notes']),
});
