import react from '@vitejs/plugin-react';
import { mnwui } from '@mnwui/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), mnwui({
    bundleVersion: '1.0.0',
    tabs: [
      { id: 'rooms', title: 'トーク', url: '/', systemIcon: 'message', selectedSystemIcon: 'message.fill', androidIcon: 'tab_rooms' },
      { id: 'settings', title: '設定', url: '/settings', systemIcon: 'gearshape', selectedSystemIcon: 'gearshape.fill' },
    ],
  })],
});
