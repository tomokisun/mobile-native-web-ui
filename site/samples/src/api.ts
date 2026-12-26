import { appState } from '@mnwui/react';

export type Memo = { id: string; title: string; body: string };

const samples: Memo[] = [
  { id: '1', title: '買い物', body: '牛乳\nパン\nコーヒー豆' },
  { id: '2', title: '読みたい本', body: '図書館で予約する' },
];

const read = () => appState.get<Memo[]>('memos') ?? samples;

export const api = {
  listMemos: async () => read(),
  getMemo: async (id: string) => {
    const memo = read().find((m) => m.id === id);
    if (!memo) throw new Error(`no memo ${id}`);
    return memo;
  },
  addMemo: (title: string, body: string) => appState.set('memos', [{ id: String(Date.now()), title, body }, ...read()]),
  removeMemo: (id: string) => appState.set('memos', read().filter((m) => m.id !== id)),
};
