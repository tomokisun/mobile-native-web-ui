import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { vanillaExtractPlugin } from '@vanilla-extract/vite-plugin';
import { mnwui } from '@mnwui/vite';
import { defineConfig } from 'vite';
const r18 = process.env.REACT === '18';
const at = (name: string) => `${import.meta.dirname}/node_modules/${name}`;
export default defineConfig({
  plugins: [react(), tailwind(), vanillaExtractPlugin(), mnwui({ tabs: [{ id: 'h', title: 'h', url: '/', systemIcon: 'house' }] })],
  resolve: { dedupe: ['react', 'react-dom'], alias: r18 ? [{ find: /^react$/, replacement: at('react18') }, { find: /^react\/(.*)/, replacement: at('react18/$1') }, { find: /^react-dom$/, replacement: at('react-dom18') }, { find: /^react-dom\/(.*)/, replacement: at('react-dom18/$1') }] : [] },
  build: { outDir: r18 ? 'dist18' : 'dist', minify: false },
});
