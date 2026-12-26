import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  // The server keeps one set of conversations.
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:4174',
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    // Uses the machine's browser when its version differs from the pinned Playwright.
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
  },
  webServer: [
    { command: 'npm run build && npx vite preview --host 127.0.0.1 --port 4174 --strictPort', url: 'http://127.0.0.1:4174', reuseExistingServer: false },
    { command: 'REPLIES=off npm start -w @mnwui/example-chat-server', cwd: '../../..', url: 'http://127.0.0.1:8791/test/state', reuseExistingServer: false },
  ],
});
