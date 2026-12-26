import type { IncomingMessage, ServerResponse } from 'node:http';
import { readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { transformWithOxc, type ViteDevServer } from 'vite';
import { describe, explain } from './errors.ts';
import { DEV_PATH, type DevEvent, type Device, type ErrorReport, type PageReport, type ShellReport } from './protocol.ts';

/** Events a developer page gets when it opens. */
const HISTORY = 2_000;
const MAX_BODY = 5_000_000;

/** The sources here, JavaScript in the npm package. */
export async function browserCode(name: 'client' | 'inspector'): Promise<string> {
  const file = join(import.meta.dirname, name + extname(import.meta.filename));
  const code = readFileSync(file, 'utf8');
  return file.endsWith('.ts') ? (await transformWithOxc(code, file, { sourcemap: false })).code : code;
}

export const deviceName = ({ platform, osVersion }: Device) =>
  `${{ ios: 'iOS', android: 'Android', browser: 'ブラウザ' }[platform] ?? platform} ${osVersion}`.trim();

/** Takes in what pages and shells report, and shows it in the terminal and at `/__mnwui/dev`. */
export function serveDevTools(server: ViteDevServer, isSdk: (file: string) => boolean): void {
  const { client } = server.environments;
  const history: DevEvent[] = [];
  const statuses = new Map<string, DevEvent>();
  const viewers = new Set<ServerResponse>();

  const publish = (event: DevEvent) => {
    if (event.type === 'status') statuses.set(event.device, event);
    else if (history.push(event) > HISTORY) history.shift();
    for (const viewer of viewers) viewer.write(`data: ${JSON.stringify(event)}\n\n`);
  };

  client.hot.on('mnwui:page', ({ device, page, url, messages }: PageReport) => {
    for (const message of messages) publish({ type: 'bridge', device: deviceName(device), page, url, message });
  });

  const routes: Record<string, (request: IncomingMessage, response: ServerResponse) => unknown> = {
    'GET /': (_, response) => {
      response.setHeader('Content-Type', 'text/html; charset=utf-8');
      response.end(readPage());
    },
    'GET /inspector.js': async (_, response) => {
      response.setHeader('Content-Type', 'text/javascript');
      response.end(await browserCode('inspector'));
    },
    'GET /events': (request, response) => {
      response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
      for (const event of [...statuses.values(), ...history]) response.write(`data: ${JSON.stringify(event)}\n\n`);
      viewers.add(response);
      request.on('close', () => viewers.delete(response));
    },
    'POST /error': async (request, response) => {
      const report = await readJson<ErrorReport>(request);
      const error = await explain(client, report, isSdk);
      const device = deviceName(report.device);
      if (!error.isCompileError) server.config.logger.error(printable(`[${device}] ${report.url} ${describe(error, server.config.root)}`), { timestamp: true });
      publish({ type: 'error', device, url: report.url, at: Date.now(), error });
      response.setHeader('Content-Type', 'application/json');
      response.end(JSON.stringify(error));
    },
    'POST /shell': async (request, response) => {
      const { device, status, metrics } = await readJson<ShellReport>(request);
      const name = deviceName(device);
      publish({ type: 'status', device: name, model: device.model, status });
      for (const metric of metrics) publish({ type: 'metric', device: name, ...metric });
      response.statusCode = 204;
      response.end();
    },
    'POST /reload': (_, response) => {
      client.hot.send({ type: 'full-reload' });
      response.statusCode = 204;
      response.end();
    },
  };

  server.middlewares.use(DEV_PATH, (request, response, next) => {
    const path = new URL(request.url ?? '/', 'http://localhost').pathname;
    const route = routes[`${request.method} ${path}`];
    if (!route) return next();
    void Promise.resolve(route(request, response)).catch((error) => {
      response.statusCode = 400;
      response.end(String(error));
    });
  });

  const printUrls = server.printUrls.bind(server);
  server.printUrls = () => {
    printUrls();
    const url = server.resolvedUrls?.local[0];
    if (url) server.config.logger.info(`  ➜  開発者向けページ: ${new URL(DEV_PATH, url)}`);
  };
}

/** Text from a device must not control the terminal. */
const printable = (text: string) => text.replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '');

async function readJson<T>(request: IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY) throw new Error('too large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as T;
}

const readPage = () => `<!doctype html>
<html lang="ja">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>MobileNativeWebUI</title>
<div id="app"></div>
<script type="module" src="${DEV_PATH}/inspector.js"></script>
</html>
`;
