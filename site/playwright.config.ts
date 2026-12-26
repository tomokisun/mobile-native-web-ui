import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  timeout: 20_000,
  use: {
    baseURL: 'http://127.0.0.1:4331',
    viewport: { width: 1280, height: 900 },
    actionTimeout: 5_000,
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
  },
  webServer: { command: 'npx vite preview --outDir dist --host 127.0.0.1 --port 4331 --strictPort', url: 'http://127.0.0.1:4331', reuseExistingServer: false },
});
