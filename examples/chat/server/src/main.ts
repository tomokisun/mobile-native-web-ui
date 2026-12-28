import { startServer } from './server.ts';

const { port } = await startServer({
  port: Number(process.env.PORT ?? 8791),
  host: process.env.HOST ?? '127.0.0.1',
  repliesAfter: process.env.REPLIES === 'off' ? undefined : 1500,
});
console.log(`chat server on http://127.0.0.1:${port}`);
