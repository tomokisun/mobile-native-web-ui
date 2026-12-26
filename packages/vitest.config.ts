import { mnwui } from '@mnwui/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Gives the tests of packages/testing an app to open.
  plugins: [mnwui({ screensDir: 'testing/test/screens', check: false })],
  test: { root: import.meta.dirname, include: ['*/test/**/*.test.{ts,tsx}'], environment: 'happy-dom' },
});
