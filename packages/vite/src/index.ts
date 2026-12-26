import type { Manifest, ManifestRoute, ManifestTab } from '@mnwui/bridge/contract';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { transformWithOxc, type Plugin, type ResolvedConfig, type UserConfig } from 'vite';
import { checkModule } from './check.ts';
import { readScreenMeta } from './screenMeta.ts';

export interface MnwuiOptions {
  /** Every module here that default-exports `defineScreen(...)` becomes a route. */
  screensDir?: string;
  tabs?: ManifestTab[];
  /** Routes without a React screen: drawn natively or opened in the in-app browser. */
  routes?: ManifestRoute[];
  bundleVersion?: string;
  /** Oldest shell that can run this bundle. */
  minShellVersion?: string;
  /** Warns about code that works on the web but not in a screen. On unless `false`. */
  check?: boolean;
  /**
   * Which scripts a built page may run, as a `script-src` list. By default only those of the bundle, because a
   * script from elsewhere could use the whole bridge. `false` leaves the page without a policy.
   */
  scripts?: string | false;
  /** Allows JSX in `.js` files, as Create React App does. */
  jsxInJs?: boolean;
}

export const MANIFEST_FILE = 'mnwui.json';
const VIRTUAL = 'virtual:mnwui/screens';
const RESOLVED = `\0${VIRTUAL}`;
const VIEWPORT = 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover, interactive-widget=resizes-content';

/** Inline scripts that are written in index.html are part of the bundle too. */
function contentPolicy(html: string, scripts = "'self' 'wasm-unsafe-eval'"): string {
  const inline = [...html.matchAll(/<script(?![^>]*\ssrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi)]
    .map(([, code]) => `'sha256-${createHash('sha256').update(code!).digest('base64')}'`);
  return `script-src ${[scripts, ...inline].join(' ')}; worker-src 'self' blob:; object-src 'none'; base-uri 'self'`;
}

/** Reproducible builds set `SOURCE_DATE_EPOCH` (seconds). */
const buildTime = () => (process.env.SOURCE_DATE_EPOCH ? Number(process.env.SOURCE_DATE_EPOCH) * 1000 : Date.now());

/**
 * React and the SDK, except the browser shell that native apps never load. A spare WebView
 * evaluates this chunk while it waits, so opening a screen loads nothing but the screen.
 */
const RUNTIME = /[\\/](?:node_modules[\\/](?:react|react-dom|scheduler|@tanstack[\\/](?:react-query|query-core))|(?:packages|@mnwui)[\\/](?:bridge|react)[\\/](?:src|dist)(?![\\/](?:browser|testing)\.))[\\/]/;

/** `packages/` here, `node_modules/@mnwui/` in an app. */
const SDK = resolve(import.meta.dirname, '../..') + sep;
/** Code of the app, also from outside the Vite root. */
const isAppCode = (id: string) => /^[^\0?]+\.[cm]?[jt]sx?$/.test(id) && !/[\\/]node_modules[\\/]/.test(id) && !resolve(id).startsWith(SDK);

type Screen = { file: string; meta: ManifestRoute };

export function mnwui(options: MnwuiOptions = {}): Plugin {
  const { tabs = [], routes = [], bundleVersion = '0.0.0', minShellVersion = '0.1.0' } = options;
  let config: ResolvedConfig;
  const dir = () => resolve(config.root, options.screensDir ?? 'src/screens');
  const isScreenFile = (file: string) => resolve(file).startsWith(dir() + sep) && /\.[jt]sx?$/.test(file);

  function scan(): Screen[] {
    if (!existsSync(dir())) return [];
    const files = readdirSync(dir(), { recursive: true, encoding: 'utf8' }).map((f) => join(dir(), f)).filter(isScreenFile).sort();
    const screens = files.flatMap((file) => {
      const meta = readScreenMeta(readFileSync(file, 'utf8'), relative(config.root, file));
      return meta ? [{ file, meta }] : [];
    });
    const seen = new Map<string, string>();
    for (const { file, meta } of screens) {
      const other = seen.get(meta.pattern);
      if (other) throw new Error(`${meta.pattern} is defined by both ${relative(config.root, other)} and ${relative(config.root, file)}`);
      seen.set(meta.pattern, file);
    }
    return screens;
  }

  const manifest = (): Manifest => ({
    version: 1, bundleVersion, minShellVersion, tabs, routes: [...scan().map((s) => s.meta), ...routes],
  });
  const manifestText = () => JSON.stringify(manifest(), null, 2);

  return {
    name: 'mnwui',
    // Bundles are served from the app's own origin at any path depth.
    config: () => ({
      base: '/',
      build: {
        target: ['safari17', 'chrome120'],
        modulePreload: { polyfill: false },
        rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'runtime', test: RUNTIME }] } } },
      },
      optimizeDeps: {
        // Vite looks for packages from here, and cannot see the screens behind the virtual module. A package
        // found only when its screen opens would reload every page.
        entries: ['index.html', `${options.screensDir ?? 'src/screens'}/**/*.{js,jsx,ts,tsx}`],
        ...(options.jsxInJs && { rolldownOptions: { moduleTypes: { '.js': 'jsx' } } }),
      },
      // Vitest hands packages to Node, which cannot import the CSS of @mnwui/react.
      test: { server: { deps: { inline: [/[\\/]@mnwui[\\/]/] } } },
    } as UserConfig),
    configResolved(resolved) { config = resolved; },
    resolveId(id) { return id === VIRTUAL ? RESOLVED : undefined; },
    transform: {
      // Before TypeScript and JSX are gone, so that the lines are those of the file.
      order: 'pre',
      handler(code, id) {
        if (!isAppCode(id)) return undefined;
        if (options.check !== false) {
          const file = relative(process.cwd(), id);
          const next = config.plugins.some((plugin) => plugin.name === 'mnwui:next');
          const isEnvDefined = (name: string) => `process.env.${name}` in (config.define ?? {});
          for (const { line, message, rule } of checkModule(code, file, { next, isEnvDefined })) this.warn(`${file}:${line} ${message} (${rule})`);
        }
        if (!options.jsxInJs || !id.endsWith('.js')) return undefined;
        return transformWithOxc(code, id, { lang: 'jsx', jsx: { runtime: 'automatic', development: !config.isProduction } });
      },
    },
    load(id) {
      if (id !== RESOLVED) return undefined;
      const rows = scan().map(({ file, meta }) =>
        `  { ...${JSON.stringify(meta)}, load: () => import(${JSON.stringify(file)}) },`);
      return `export const bundleVersion = ${JSON.stringify(bundleVersion)};\nexport const screens = [\n${rows.join('\n')}\n];\n`;
    },
    transformIndexHtml(html, { server }) {
      const policy = !server && options.scripts !== false && contentPolicy(html, options.scripts);
      return {
        html: html.replace(/\s*<meta name="viewport"[^>]*>/, ''),
        tags: [
          ...(policy ? [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' as const }] : []),
          { tag: 'meta', attrs: { name: 'viewport', content: VIEWPORT }, injectTo: 'head-prepend' },
          // Makes the layer of the SDK's defaults the first one, so the styles of the app win.
          { tag: 'style', children: '@layer mnwui;', injectTo: 'head-prepend' },
        ],
      };
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: MANIFEST_FILE, source: JSON.stringify({ ...manifest(), builtAt: buildTime() }, null, 2) });
    },
    configureServer(server) {
      server.middlewares.use(`/${MANIFEST_FILE}`, (_request, response) => {
        response.setHeader('Content-Type', 'application/json');
        response.end(manifestText());
      });
      const refresh = (file: string) => {
        if (!isScreenFile(file)) return;
        const module = server.moduleGraph.getModuleById(RESOLVED);
        if (module) void server.reloadModule(module);
      };
      server.watcher.on('add', refresh).on('unlink', refresh);
    },
  };
}

export default mnwui;
