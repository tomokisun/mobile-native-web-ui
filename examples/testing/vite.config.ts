import { mnwui } from '@mnwui/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), mnwui({
    tabs: [
      { id: 'shop', title: '商品', url: '/', systemIcon: 'bag' },
      { id: 'account', title: 'アカウント', url: '/account', systemIcon: 'person' },
    ],
  })],
  // The SDK is linked from packages/, which has its own node_modules.
  resolve: { dedupe: ['react', 'react-dom'] },
  test: {
    server: { deps: { inline: [/@tanstack/] } },
    environment: 'happy-dom',
    include: ['test/**/*.test.tsx'],
  },
});
