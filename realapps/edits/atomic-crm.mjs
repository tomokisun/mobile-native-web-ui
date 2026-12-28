import { edit } from './edit.mjs';

// The demo data takes the place of Supabase.
edit('mobile/web/src/app.tsx', ["'../../../src/App.tsx'", "'../../../demo/App.tsx'"]);
edit('mobile/web/package.json', ['"build": "vite build"', '"build": "vite build --mode demo"']);
// index.html loads a script that a Vite plugin of the app writes.
edit('mobile/web/index.html', ['<meta charset="utf-8" />', '<meta charset="utf-8" />\n    <script vite-ignore src="/config.js"></script>']);
edit('mobile/web/vite.config.ts',
  ["import { mnwui }", "import { runtimeConfig } from '../../scripts/renderRuntimeConfig.ts';\nimport { mnwui }"],
  ['plugins: [react(),', 'plugins: [react(), runtimeConfig(),']);
