import { mnwui } from '@mnwui/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), mnwui({
    bundleVersion: '1.0.0',
    tabs: [{ id: 'home', title: 'ホーム', url: '/', systemIcon: 'house' }],
    routes: [{ pattern: '/about', presentation: 'push', native: 'about', options: { title: 'このアプリについて' } }],
  })],
  test: { environment: 'happy-dom' },
});
