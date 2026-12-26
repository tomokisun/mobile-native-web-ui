import { appState } from '@mnwui/react';

export type Item = { id: number; name: string; price: number; description: string; inStock: boolean; liked: boolean };
export type Review = { id: number; author: string; body: string };

const NAMES = ['マグカップ', 'トートバッグ', 'ノート', 'デスクライト', 'ブランケット'];
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Screens run in separate WebViews, so what a server would remember lives in the shared app state.
const likes = () => appState.get<number[]>('api.likes') ?? [];

const makeItem = (id: number): Item => ({
  id,
  name: `${NAMES[id % NAMES.length]} ${id}`,
  price: 800 + (id * 370) % 9000,
  description: '毎日の暮らしで長く使えるように、素材と形を見直しました。'.repeat(4),
  inStock: id % 3 !== 0,
  liked: likes().includes(id),
});

/** The catalogue ships with the bundle, so every screen that uses it also works offline. */
export const api = {
  listItems: async (count = 100): Promise<Item[]> => Array.from({ length: count }, (_, i) => makeItem(i + 1)),
  getItem: async (id: number): Promise<Item> => makeItem(id),
  setLiked: (id: number, liked: boolean): Promise<void> =>
    appState.set('api.likes', liked ? [...likes(), id] : likes().filter((other) => other !== id)),
  listReviews: async (itemId: number, delay = 0): Promise<Review[]> => {
    if (delay > 0) await wait(delay);
    return Array.from({ length: 12 }, (_, i) => ({ id: i, author: `ユーザー${itemId + i}`, body: '届いてすぐ使い始めました。' }));
  },
  /** The only real network call. UI tests host this server and stop it to cause a failure. */
  getNews: async (): Promise<string> => {
    const response = await fetch('http://127.0.0.1:8787/news', { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.text();
  },
};
