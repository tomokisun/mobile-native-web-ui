import { authFetch } from '@mnwui/react';

export interface Item { id: string; name: string; price: number }
export interface Review { stars: number; text: string }

export class HttpError extends Error {
  constructor(readonly status: number) { super(`HTTP ${status}`); }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await authFetch(`https://api.example.com${path}`, {
    method, ...(body !== undefined && { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }),
  });
  if (!response.ok) throw new HttpError(response.status);
  return response.json() as Promise<T>;
}

export const api = {
  items: () => request<Item[]>('GET', '/items'),
  item: (id: string) => request<Item>('GET', `/items/${id}`),
  me: () => request<{ name: string }>('GET', '/me'),
  addToCart: (id: string) => request<{ count: number }>('POST', '/cart', { id }),
  review: (id: string, review: Review) => request<Review>('POST', `/items/${id}/reviews`, review),
};
