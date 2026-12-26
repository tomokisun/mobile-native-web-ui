import type { Draft, Message, Page, Picture, Room } from '../../server/src/api.ts';

export { ME, type Message, type Page, type Picture, type Room, type ServerEvent } from '../../server/src/api.ts';

const SERVER: string = import.meta.env.VITE_CHAT_SERVER ?? 'http://127.0.0.1:8791';
export const SOCKET = SERVER.replace(/^http/, 'ws');

/** The server answered, and sending the same thing again will not help. */
export class Refused extends Error {}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(SERVER + path, { ...init, signal: AbortSignal.timeout(20_000) });
  if (response.ok) return response.json();
  throw response.status >= 400 && response.status < 500 ? new Refused(`${response.status}`) : new Error(`${response.status}`);
}
const post = <T>(path: string, body: unknown) => request<T>(path, { method: 'POST', body: JSON.stringify(body) });

export const server = {
  rooms: () => request<Room[]>('/rooms'),
  latest: (roomId: string, limit: number) => request<Page>(`/rooms/${roomId}/messages?limit=${limit}`),
  before: (roomId: string, seq: number, limit: number) => request<Page>(`/rooms/${roomId}/messages?before=${seq}&limit=${limit}`),
  after: (roomId: string, seq: number, limit: number) => request<Page>(`/rooms/${roomId}/messages?after=${seq}&limit=${limit}`),
  send: (roomId: string, draft: Draft) => post<Message>(`/rooms/${roomId}/messages`, draft),
  read: (roomId: string, seq: number) => post(`/rooms/${roomId}/read`, { seq }),
  upload: async (picture: Blob) => (await request<{ url: string }>('/pictures', { method: 'POST', body: picture })).url,
  urlOf: (picture: Picture) => (picture.url.startsWith('blob:') ? picture.url : SERVER + picture.url),
};
