#!/usr/bin/env node
// A small OTLP/HTTP receiver with a dashboard, to see the SDK's telemetry without any service.
// It keeps everything in memory and only listens on this machine. Not meant for production.
import { createServer } from 'node:http';
import { gunzipSync } from 'node:zlib';
import { page } from './page.mjs';
import { Store } from './summary.mjs';

const MAX_BODY = 4 * 1024 * 1024;

export function start(port = 4318) {
  const store = new Store();
  const server = createServer(async (request, response) => {
    const reply = (status, body, type = 'application/json') => response.writeHead(status, { 'content-type': `${type}; charset=utf-8` }).end(body);
    const { pathname, searchParams } = new URL(request.url, 'http://localhost');
    if (request.method === 'GET' && pathname === '/') {
      const os = searchParams.get('os') ?? undefined;
      return reply(200, page(store.summary(os && { os }), os), 'text/html');
    }
    const signal = request.method === 'POST' && /^\/v1\/(metrics|logs)$/.exec(pathname)?.[1];
    if (!signal) return reply(404, '{}');
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
      size += chunk.length;
      if (size > MAX_BODY) return reply(413, '{}');
      chunks.push(chunk);
    }
    try {
      const body = Buffer.concat(chunks);
      store[signal](JSON.parse(request.headers['content-encoding'] === 'gzip' ? gunzipSync(body, { maxOutputLength: MAX_BODY }) : body));
      reply(200, '{}');
    } catch (error) {
      reply(400, JSON.stringify({ message: String(error) }));
    }
  });
  return new Promise((resolve) => { server.listen(port, '127.0.0.1', () => resolve(server)); });
}

if (import.meta.main) {
  const server = await start(Number(process.env.PORT ?? 4318));
  console.log(`http://localhost:${server.address().port}`);
}
