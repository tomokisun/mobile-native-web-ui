import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocketServer } from 'ws';
import { ME, type Draft, type ServerEvent } from './api.ts';
import { ChatData, drawPicture } from './data.ts';

/**
 * A chat server that lives in memory. Besides the API of the app it has `/test/…`, which tests use
 * to speak as someone else and to cut the connection:
 *
 *   POST /test/reset
 *   POST /test/say      { roomId, sender, text, count, everyMs }
 *   POST /test/network  { online }
 *   POST /test/report   anything; it is printed
 *   GET  /test/state    { rooms, requests, sockets }
 */
export async function startServer({ port = 0, host = '127.0.0.1', repliesAfter }: { port?: number; host?: string; repliesAfter?: number } = {}) {
  const data = new ChatData();
  const uploads = new Map<string, { type: string; body: Buffer }>();
  let online = true;
  let requests: string[] = [];
  let timers: ReturnType<typeof setInterval>[] = [];

  const sockets = new WebSocketServer({ noServer: true });
  const broadcast = (event: ServerEvent) => sockets.clients.forEach((socket) => socket.send(JSON.stringify(event)));
  const say = (roomId: string, sender: string, draft: Partial<Draft>) => {
    const { message, isNew } = data.add(roomId, sender, draft);
    if (isNew) broadcast({ type: 'message', message });
    return message;
  };

  async function test(path: string, body: any): Promise<unknown> {
    switch (path) {
      case '/test/reset':
        timers.forEach(clearInterval);
        [online, requests, timers] = [true, [], []];
        uploads.clear();
        return data.reset();
      case '/test/say': {
        const { roomId = 'ito', sender = '伊藤', text = 'こんにちは', count = 1, everyMs = 0 } = body;
        let said = 0;
        const next = () => { said += 1; say(roomId, sender, { text: count > 1 ? `${text} ${said}` : text }); };
        if (everyMs === 0) while (said < count) next();
        else {
          const timer = setInterval(() => { next(); if (said >= count) clearInterval(timer); }, everyMs);
          timers.push(timer);
        }
        return {};
      }
      case '/test/network':
        online = body.online;
        if (!online) sockets.clients.forEach((socket) => socket.terminate());
        return {};
      case '/test/report':
        console.log('report', JSON.stringify(body));
        return {};
      case '/test/state':
        return { rooms: data.list(), requests, sockets: sockets.clients.size };
      default:
        throw new Error(`unknown ${path}`);
    }
  }

  async function api(request: IncomingMessage, response: ServerResponse, url: URL): Promise<void> {
    const route = `${request.method} ${url.pathname}`;
    const json = (value: unknown, status = 200) => {
      response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(value ?? {}));
    };
    const picture = url.pathname.match(/^\/pictures\/(\d+)$/);
    if (picture) {
      return void response.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'max-age=86400' }).end(drawPicture(Number(picture[1])));
    }
    const upload = uploads.get(url.pathname);
    if (upload) return void response.writeHead(200, { 'Content-Type': upload.type, 'Cache-Control': 'max-age=86400' }).end(upload.body);
    if (route === 'GET /rooms') return json(data.list());
    if (route === 'POST /pictures') {
      const path = `/pictures/${randomUUID()}`;
      uploads.set(path, { type: request.headers['content-type'] ?? 'image/jpeg', body: await read(request) });
      return json({ url: path });
    }
    const [, roomId, action] = url.pathname.match(/^\/rooms\/([^/]+)\/(\w+)$/) ?? [];
    if (!roomId || !data.has(roomId)) return json({ message: 'not found' }, 404);
    const number = (name: string) => (url.searchParams.has(name) ? Number(url.searchParams.get(name)) : undefined);
    switch (`${request.method} ${action}`) {
      case 'GET messages':
        return json(data.page(roomId, { before: number('before'), after: number('after'), limit: number('limit') ?? 50 }));
      case 'POST messages': {
        const message = say(roomId, ME, JSON.parse(String(await read(request))));
        if (repliesAfter !== undefined) setTimeout(() => say(roomId, data.list().find((r) => r.id === roomId)!.name, { text: `「${message.text ?? '写真'}」ですね` }), repliesAfter);
        return json(message);
      }
      case 'POST read':
        data.read(roomId, JSON.parse(String(await read(request))).seq);
        broadcast({ type: 'read', roomId });
        return json({});
      default:
        return json({ message: 'not found' }, 404);
    }
  }

  const server = createServer(async (request, response) => {
    const url = new URL(request.url!, 'http://chat.invalid');
    response.setHeader('Access-Control-Allow-Origin', '*');
    response.setHeader('Access-Control-Allow-Headers', 'authorization, content-type');
    try {
      if (url.pathname.startsWith('/test/')) {
        const body = String(await read(request));
        const answer = await test(url.pathname, body ? JSON.parse(body) : {});
        return void response.end(JSON.stringify(answer ?? {}));
      }
      if (!online) return void request.socket.destroy();
      if (request.method === 'OPTIONS') return void response.writeHead(204).end();
      requests.push(`${request.method} ${request.url}`);
      await api(request, response, url);
    } catch (error) {
      response.writeHead(500).end(String(error));
    }
  });
  server.on('upgrade', (request, socket, head) => {
    if (!online) return void socket.destroy();
    sockets.handleUpgrade(request, socket, head, (client) => { client.on('error', () => {}); });
  });
  await new Promise<void>((resolve) => { server.listen(port, host, resolve); });
  return { port: (server.address() as AddressInfo).port, close: () => { timers.forEach(clearInterval); sockets.clients.forEach((s) => s.terminate()); server.close(); } };
}

async function read(request: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk);
  return Buffer.concat(chunks);
}
