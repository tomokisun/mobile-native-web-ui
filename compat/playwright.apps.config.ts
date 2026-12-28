import { defineConfig } from '@playwright/test';
import base from './playwright.config.ts';

/** Apps that `build-apps.sh` made in $APPS. */
const APPS = [{ name: 'new', web: 'new/web' }, { name: 'vite', web: 'vite/mobile/web' }, { name: 'cra', web: 'cra/mobile/web' }, { name: 'next', web: 'next/mobile/web' }, { name: 'rr5', web: 'rr5/mobile/web' }];

export default defineConfig({
  ...base,
  testDir: 'app-tests',
  projects: APPS.map(({ name }, i) => ({ name, testMatch: `${name}.spec.ts`, use: { baseURL: `http://127.0.0.1:${4311 + i}` } })),
  webServer: APPS.map(({ web }, i) => ({
    // The dev server resolves packages in its own way, so both are worth a run.
    command: `npx vite ${process.env.DEV ? '--mode production' : 'preview'} --host 127.0.0.1 --port ${4311 + i} --strictPort`,
    cwd: `${process.env.APPS}/${web}`,
    url: `http://127.0.0.1:${4311 + i}`,
    reuseExistingServer: false,
  })),
});
