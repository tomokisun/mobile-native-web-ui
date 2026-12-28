import { status, type Situation } from '@mnwui/testing';

const items = [
  { id: '1', name: 'コーヒー豆', price: 1800 },
  { id: '2', name: 'マグカップ', price: 2400 },
];

/** A server that works. Vitest, Playwright and Storybook all start from it. */
export const shop: Situation = {
  api: {
    'GET /items': items,
    'GET /items/:id': ({ params }: { params: { id: string } }) => items.find((item) => item.id === params.id) ?? status(404),
    'POST /items/:id/reviews': ({ body }: { body: unknown }) => body,
    // Only for those who are logged in.
    'POST /cart': ({ headers }: { headers: Record<string, string> }) => (headers.authorization ? { count: 1 } : status(401)),
    'GET /me': ({ headers }: { headers: Record<string, string> }) => (headers.authorization ? { name: '山田' } : status(401)),
  },
};

export const loggedIn: Situation = { ...shop, session: { token: 'token' } };
