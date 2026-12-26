import { copyHead, edit } from './edit.mjs';

// What the Vite config of the app does: Sass, SVG components and packages of the workspace from their sources.
edit('mobile/web/package.json', ['"typescript":', '"sass-embedded": "^1.89.0",\n    "vite-plugin-svgr": "^4.3.0",\n    "typescript":']);
edit('mobile/web/vite.config.ts',
  ["import { mnwui }", "import svgr from 'vite-plugin-svgr';\nimport { mnwui }"],
  ['plugins: [react(),', 'plugins: [react(), svgr(),'],
  ["envDir: '../..'", "envDir: '../../..'"],
  ["publicDir: '../../public'", "publicDir: '../../../public'"],
  ['tsconfigPaths: true,', "tsconfigPaths: true,\n    conditions: ['excalidraw-source', 'module', 'browser', 'development|production'],"],
  ["fs: { allow: ['../..'] }", "fs: { allow: ['../../..'] }"]);
// The height of the page is a style in index.html.
copyHead('#root {');
