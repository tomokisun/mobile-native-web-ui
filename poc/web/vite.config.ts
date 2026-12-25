import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The iOS shell serves dist/ from app://local/, so asset URLs stay relative.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true, target: 'safari16', modulePreload: { polyfill: false } },
});
