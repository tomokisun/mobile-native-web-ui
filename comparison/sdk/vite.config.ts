import { mnwui } from '@mnwui/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), mnwui({ tabs: [{ id: 'home', title: 'ホーム', url: '/', systemIcon: 'house' }] })],
});
