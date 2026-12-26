import { defineConfig } from '@playwright/test';
import base from './playwright.config.ts';

/** The dev server, with the source changing under open screens. One at a time, because they share it. */
export default defineConfig({
  ...base,
  testDir: 'dev-tests',
  fullyParallel: false,
  workers: 1,
  projects: [{ name: 'dev', use: { baseURL: 'http://127.0.0.1:4321' } }],
  webServer: { command: 'node ../tools/dev-server.mjs 4321', url: 'http://127.0.0.1:4321', reuseExistingServer: false },
});
