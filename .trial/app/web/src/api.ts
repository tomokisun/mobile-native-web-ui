import { authFetch, defineWrite, invalidateQueries, isNative } from '@mnwui/react';

const BASE = import.meta.env.VITE_API ?? 'http://localhost:8787';
// The browser shell has no token, so `npx vite` talks to the server with a fixed one.
const request: typeof authFetch = (input, init) => {
  if (isNative()) return authFetch(input, init);
  const headers = new Headers(init?.headers);
  headers.set('Authorization', 'Bearer dev-token');
  return fetch(input, { ...init, headers });
};
export type Report = { id: string; site: string; body: string; weather: string; comments: string[] };
export type Page = { items: Report[]; next: number | null };

async function get<T>(path: string): Promise<T> {
  const response = await request(BASE + path);
  if (!response.ok) throw Object.assign(new Error(`${path}: ${response.status}`), { status: response.status });
  return response.json();
}
export const api = {
  list: (offset: number) => get<Page>(`/reports?offset=${offset}`),
  get: (id: string) => get<Report>(`/reports/${id}`),
};
const post = (path: string, body: unknown, id: string, signal: AbortSignal) => request(BASE + path, {
  method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': id }, body: JSON.stringify(body), signal,
});
export const addReport = defineWrite({
  name: 'addReport',
  send: (r: { site: string; body: string; weather: string }, { id, signal }) => post('/reports', r, id, signal),
  onSent: () => invalidateQueries(['reports']),
});
export const addComment = defineWrite({
  name: 'addComment',
  send: (c: { reportId: string; text: string }, { id, signal }) => post(`/reports/${c.reportId}/comments`, { text: c.text }, id, signal),
  onSent: (_, { reportId }) => invalidateQueries(['report', reportId]),
});
