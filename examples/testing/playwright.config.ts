import { defineConfig } from '@playwright/test';

const app = 'http://127.0.0.1:4310';
const storybook = 'http://127.0.0.1:4311';
const reuseExistingServer = !process.env.CI;

export default defineConfig({
  fullyParallel: true,
  use: {
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
  },
  projects: [
    { name: 'app', testDir: 'e2e', use: { baseURL: app } },
    { name: 'stories', testDir: 'stories', use: { baseURL: storybook } },
  ],
  webServer: [
    { command: 'npx vite build --logLevel error && npx vite preview --host 127.0.0.1 --port 4310 --strictPort --bypass-lock', url: app, reuseExistingServer },
    {
      command: 'npx storybook build --quiet --disable-telemetry && npx vite preview --outDir storybook-static --host 127.0.0.1 --port 4311 --strictPort --bypass-lock',
      url: storybook, reuseExistingServer,
    },
  ],
});
