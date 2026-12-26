import { resolve } from 'node:path';
import { loadEnv, type Plugin } from 'vite';
import { SERVER_EXPORTS, withoutServerExports } from './server-exports.ts';

const MODULES = ['link', 'navigation', 'router', 'image', 'dynamic', 'head'];

/**
 * Lets client components written for Next.js run in a screen: `next/link`, `next/navigation`
 * and the like open native screens, and `process.env.NEXT_PUBLIC_*` has its value.
 * `getServerSideProps` and the like are left out of the pages, and their props with them.
 * Server components, server actions and route handlers stay on the server.
 */
export function nextAdapter(): Plugin {
  return {
    name: 'mnwui:next',
    enforce: 'pre',
    config: ({ root = '.', envDir }, { mode }) => {
      const env = envDir === false ? {} : loadEnv(mode, resolve(root, envDir ?? '.'), 'NEXT_PUBLIC_');
      return {
        resolve: { alias: MODULES.map((name) => ({ find: new RegExp(`^next/${name}(\\.js)?$`), replacement: `@mnwui/adapters/next/${name}` })) },
        define: Object.fromEntries(Object.entries(env).map(([key, value]) => [`process.env.${key}`, JSON.stringify(value)])),
      };
    },
    transform(code, id) {
      const file = id.split('?')[0];
      if (!/\/pages\/.*\.[jt]sx?$/.test(file) || file.includes('/node_modules/') || !SERVER_EXPORTS.test(code)) return undefined;
      return { code: withoutServerExports(code, file), map: null };
    },
  };
}
