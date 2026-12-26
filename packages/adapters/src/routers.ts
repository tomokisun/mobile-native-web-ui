import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Plugin } from 'vite';

const REACT_ROUTER = /^react-router(-dom)?(\/dom)?$/;
const PREFIX = '\0mnwui-router:';

/** What replaces the parts of a router that read the URL of the page. */
const replacement = (source: string, version: number): string | undefined => {
  if (source === '@tanstack/react-router') return "{ ScreenRouterProvider as RouterProvider } from '@mnwui/adapters/tanstack-router'";
  if (REACT_ROUTER.test(source)) {
    return version <= 5
      ? "{ ScreenRouter as BrowserRouter, ScreenRouter as HashRouter, ScreenRouter as Router } from '@mnwui/adapters/react-router-5'"
      : "{ ScreenRouter as BrowserRouter, ScreenRouter as HashRouter, ScreenRouterProvider as RouterProvider, createScreenRouter as createBrowserRouter, createScreenRouter as createHashRouter } from '@mnwui/adapters/react-router'";
  }
  return source === 'history' && version <= 5 ? "{ createScreenHistory as createBrowserHistory, createScreenHistory as createHashHistory } from '@mnwui/adapters/react-router-5'" : undefined;
};

/**
 * Lets an app keep the router it was written with, wherever it is made: `BrowserRouter`,
 * `createBrowserRouter`, the `RouterProvider` of TanStack Router and the like become those of
 * `@mnwui/adapters` in the code of the app. Packages keep their imports.
 */
export function routerAdapter(): Plugin {
  let version = 99;
  return {
    name: 'mnwui:routers',
    enforce: 'pre',
    config({ root = '.' }) {
      const reactRouter = majorOf('react-router', root);
      version = reactRouter ?? 99;
      const has = (name: string) => majorOf(name, root) !== undefined;
      // The dev server cannot look into the modules made here, and would find these too late.
      const include = ['react-router', 'react-router-dom', '@tanstack/react-router', ...(version <= 5 ? ['history'] : [])].filter(has);
      if (reactRouter !== undefined) include.push(`@mnwui/adapters/react-router${version <= 5 ? '-5' : ''}`);
      if (has('@tanstack/react-router')) include.push('@mnwui/adapters/tanstack-router');
      return { optimizeDeps: { include } };
    },
    async resolveId(source, importer) {
      if (!importer || importer.startsWith(PREFIX) || /[\\/]node_modules[\\/]/.test(importer) || !replacement(source, version)) return undefined;
      // The adapters themselves, when they are linked instead of installed.
      if (dirname(importer.split('?')[0]) === import.meta.dirname) return undefined;
      return PREFIX + source;
    },
    load(id) {
      if (!id.startsWith(PREFIX)) return undefined;
      const source = id.slice(PREFIX.length);
      // A name of its own wins over the same one from `export *`.
      return `export * from '${source}';\nexport ${replacement(source, version)};\n`;
    },
  };
}

function majorOf(name: string, from: string): number | undefined {
  for (let dir = realpathSync(from); ; dir = dirname(dir)) {
    const file = join(dir, 'node_modules', name, 'package.json');
    if (existsSync(file)) return Number.parseInt((JSON.parse(readFileSync(file, 'utf8')) as { version: string }).version, 10);
    if (dir === dirname(dir)) return undefined;
  }
}
