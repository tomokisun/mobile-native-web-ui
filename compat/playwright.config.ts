import { defineConfig } from '@playwright/test';

/** The same screens run on each version of React the SDK supports. */
const REACTS = [{ version: '19', port: 4301 }, { version: '18', port: 4302 }];

export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  timeout: 15_000,
  use: {
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    actionTimeout: 5_000,
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
  },
  projects: [
    ...REACTS.map(({ version, port }) => ({
      name: `react${version}`,
      metadata: { react: version },
      use: { baseURL: `http://127.0.0.1:${port}` },
    })),
    // The parts of the UI kit draw native controls, which the engine of iOS does its own way.
    {
      name: 'webkit',
      testMatch: ['kit*.spec.ts', 'access.spec.ts'],
      grepInvert: /android/,
      use: { browserName: 'webkit' as const, baseURL: `http://127.0.0.1:${REACTS[0].port}`, launchOptions: {} },
    },
  ],
  webServer: REACTS.map(({ version, port }) => ({
    command: `npx vite build --logLevel error && npx vite preview --host 127.0.0.1 --port ${port} --strictPort --bypass-lock`,
    env: { REACT: version, NEXT_PUBLIC_GREETING: 'env ok' },
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false,
  })),
});
