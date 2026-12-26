import { edit, write } from './edit.mjs';

edit('mobile/web/src/app.tsx',
  ["import router from '../../../src/router'", "import { routeConfig } from '../../../src/router'"],
  ['routes={router}', 'routes={routeConfig}']);
// The API is not where the screens come from.
write('.env.local', 'VITE_API_ORIGIN=http://127.0.0.1:8081\n');
edit('src/connect.ts',
  ['baseUrl: window.location.origin', 'baseUrl: import.meta.env.VITE_API_ORIGIN ?? window.location.origin'],
  ['credentials: "include"', 'credentials: import.meta.env.VITE_API_ORIGIN ? "omit" : "include"']);
