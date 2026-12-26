#!/usr/bin/env node
// Opens the starter in a browser on its dev server and follows a link, because Vite prepares
// packages from node_modules differently from the sources used inside this repository.
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { chromium } from 'playwright';

const app = process.argv[2];
const url = 'http://127.0.0.1:5199/';
const server = spawn(process.execPath, [join(app, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', '5199', '--strictPort'], { cwd: app, stdio: 'inherit' });
try {
  for (let i = 0; !(await fetch(url).then((r) => r.ok, () => false)); i++) {
    if (i > 50) throw new Error('the dev server did not start');
    await new Promise((r) => setTimeout(r, 200));
  }
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(url);
  await page.getByText('マグカップ').click();
  await page.getByText('2400円').waitFor();
  await browser.close();
  if (errors.length) throw new Error(errors.join('\n'));
  console.log('dev server: ok');
} finally {
  server.kill();
}
