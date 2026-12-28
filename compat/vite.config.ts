import { nextAdapter } from '@mnwui/adapters/next';
import { mnwui } from '@mnwui/vite';
import tailwind from '@tailwindcss/vite';
import { vanillaExtractPlugin } from '@vanilla-extract/vite-plugin';
import react from '@vitejs/plugin-react';
import { defineConfig, type Alias } from 'vite';

/** The oldest supported versions, next to the current ones. React Router 8 itself needs React 19. */
const OLD = { react: 'react18', 'react-dom': 'react-dom18', 'react-router': 'react-router6', 'react-router-dom': 'react-router-dom6' };
const isOld = process.env.REACT === '18';

const oldest: Alias[] = Object.entries(OLD)
  .map(([name, installed]) => ({ find: new RegExp(`^${name}(?=$|/)`), replacement: `${import.meta.dirname}/node_modules/${installed}` }));

export default defineConfig({
  plugins: [react(), tailwind(), vanillaExtractPlugin(), nextAdapter(), mnwui({ tabs: [{ id: 'home', title: 'Home', url: '/', systemIcon: 'house' }] })],
  resolve: {
    // The SDK is linked from packages/, which has its own node_modules.
    dedupe: ['react', 'react-dom', 'react-router', '@tanstack/react-router', '@tanstack/react-query', 'wouter'],
    alias: isOld ? oldest : [{ find: 'react-router-dom', replacement: 'react-router' }],
  },
  build: { outDir: isOld ? 'dist18' : 'dist', minify: false },
});
