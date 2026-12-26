import { mnwui } from '@mnwui/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), mnwui({
    tabs: [
      { id: 'shop', title: 'お店', url: '/shop', systemIcon: 'house' },
      { id: 'cart', title: 'カート', url: '/cart', systemIcon: 'cart' },
    ],
    routes: [{ pattern: '/help', presentation: 'external' }],
    // build.mjs puts the code into the page after the hashes were taken.
    scripts: false,
  })],
});
