import { mnwui } from '@mnwui/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({ plugins: [react(), mnwui({
  tabs: [
    { id: 'items', title: '商品', url: '/', systemIcon: 'cart' },
    { id: 'settings', title: '設定', url: '/settings', systemIcon: 'gearshape' },
  ],
})] });
