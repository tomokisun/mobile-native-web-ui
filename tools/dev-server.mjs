#!/usr/bin/env node
// Serves a copy of integration/web from a Vite dev server for tests that change the source while a
// screen is open. POST /__test/edit { file, from, to } replaces text; POST /__test/reset restores all.
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { createServer } from 'vite';

const source = join(import.meta.dirname, '../integration/web');
const root = join(import.meta.dirname, '../integration/.dev');
const port = Number(process.argv[2] ?? 5199);

rmSync(root, { recursive: true, force: true });
cpSync(source, root, { recursive: true, filter: (path) => !/[\\/](dist|node_modules)$/.test(path) });

/** Files as they were, by path. */
const originals = new Map();

const actions = {
  '/edit': ({ file, from, to }) => {
    const path = resolve(root, file);
    if (!path.startsWith(join(root, 'src') + sep)) throw new Error(`not a source file: ${file}`);
    const text = readFileSync(path, 'utf8');
    if (!text.includes(from)) throw new Error(`${file} has no ${from}`);
    if (!originals.has(path)) originals.set(path, text);
    writeFileSync(path, text.replace(from, () => to));
  },
  '/reset': () => {
    for (const [path, text] of originals) writeFileSync(path, text);
    originals.clear();
  },
};

const testing = {
  name: 'testing',
  configureServer(server) {
    server.middlewares.use('/__test', async (request, response) => {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      try {
        actions[request.url](JSON.parse(Buffer.concat(chunks).toString() || '{}'));
      } catch (error) {
        response.statusCode = 400;
        response.write(String(error));
      }
      response.end();
    });
  },
};

const server = await createServer({ root, configFile: join(root, 'vite.config.ts'), server: { host: true, port, strictPort: true }, plugins: [testing] });
await server.listen();
server.printUrls();
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => void server.close().then(() => process.exit()));
