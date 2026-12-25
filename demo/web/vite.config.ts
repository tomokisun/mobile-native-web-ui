import react from '@vitejs/plugin-react';
import { mnwui } from '@mnwui/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), mnwui({
    bundleVersion: process.env.DEMO_BUNDLE_VERSION ?? '1.0.0',
    tabs: [
      { id: 'items', title: '商品', url: '/', systemIcon: 'bag' },
      { id: 'lab', title: 'ラボ', url: '/lab', systemIcon: 'testtube.2' },
      { id: 'account', title: 'アカウント', url: '/account', systemIcon: 'person' },
    ],
    routes: [{ pattern: '/lab/native-screen', presentation: 'push', native: 'demoNative', options: { title: 'ネイティブ画面' } }],
  })],
});
