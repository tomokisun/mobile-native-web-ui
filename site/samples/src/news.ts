import { appState } from '@mnwui/react';

const ARTICLES = [
  { id: '1', title: '駅前に図書館が開館', body: '朝8時から夜9時まで、だれでも利用できます。' },
  { id: '2', title: '週末は晴れの予報', body: '日中は暖かく、朝晩は冷え込みます。' },
  { id: '3', title: '商店街で朝市', body: '毎月第1日曜日に開きます。' },
];

/** Stands in for a server that takes a moment to answer. */
const answer = <T>(value: () => T, ms: number) => new Promise<T>((resolve) => setTimeout(() => resolve(value()), ms));
const likes = (id: string) => appState.get<number>(`likes.${id}`) ?? 0;

export const news = {
  list: () => answer(() => ({
    updatedAt: new Date().toLocaleTimeString('ja-JP'),
    articles: ARTICLES.map(({ id, title }) => ({ id, title, likes: likes(id) })),
  }), 400),
  get: (id: string) => answer(() => ({ ...ARTICLES.find((a) => a.id === id)!, likes: likes(id) }), 900),
  like: (id: string) => appState.set(`likes.${id}`, likes(id) + 1),
};
