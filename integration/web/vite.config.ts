import { mnwui } from '@mnwui/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), mnwui({
    bundleVersion: '1.0.0',
    tabs: [
      { id: 'home', title: 'ホーム', url: '/', systemIcon: 'house' },
      { id: 'settings', title: '設定', url: '/settings', systemIcon: 'gearshape' },
    ],
    routes: [{ pattern: '/help/*', presentation: 'external' }],
  })],
});
