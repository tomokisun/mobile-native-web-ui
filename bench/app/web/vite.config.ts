import { mnwui } from '@mnwui/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({ plugins: [react(), mnwui({
  tabs: [
    { id: 'home', title: 'ベンチ', url: '/', systemIcon: 'house' },
    { id: 'more', title: 'その他', url: '/more', systemIcon: 'ellipsis' },
  ],
})] });
