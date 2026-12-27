import { mnwui } from '@mnwui/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), mnwui({
    bundleVersion: '1.0.0',
    tabs: [{ id: 'home', title: '日報', url: '/', systemIcon: 'house' }, { id: 'account', title: 'アカウント', url: '/account', systemIcon: 'person' }],
    routes: [{ pattern: '/about', presentation: 'push', native: 'about', options: { title: 'このアプリについて' } }],
  })],
  test: { environment: 'happy-dom' },
});
