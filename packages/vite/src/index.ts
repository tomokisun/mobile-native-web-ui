import type { Manifest, ManifestRoute, ManifestTab } from '@mnwui/bridge/contract';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { transformWithOxc, type Plugin, type ResolvedConfig, type UserConfig } from 'vite';
import { adaptersIn, checkModule } from './check.ts';
import { browserCode, serveDevTools } from './dev/server.ts';
import { readScreenMeta } from './screenMeta.ts';
import { manifestTheme, themeCss, type Theme } from './theme.ts';
import { untranslated } from './translations.ts';
import { exportsDefault, tabsWithoutScreen } from './unreachable.ts';

export type { ManifestRoute, ManifestTab, Theme };

export interface MnwuiOptions {
  /** Every module here that default-exports `defineScreen(...)` becomes a route. */
  screensDir?: string;
  tabs?: ManifestTab[];
  /** Routes without a React screen: drawn natively or opened in the in-app browser. */
  routes?: ManifestRoute[];
  /**
   * Languages of the app and the translations of the titles of its tabs and screens, by the title as it
   * is written in the code: `{ ja: {}, en: { 設定: 'Settings' } }`. The first language is the one the titles
   * are written in, and the one for devices with none of them.
   */
  locales?: Record<string, Record<string, string>>;
  /** Colours and roundness of the UI kit on both platforms, light and dark. The colours also go into the manifest for the native bars. */
  theme?: Theme;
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

const MANIFEST_FILE = 'mnwui.json';
const VIRTUAL = 'virtual:mnwui/screens';
const RESOLVED = `\0${VIRTUAL}`;
const DEV_CLIENT = 'virtual:mnwui/dev-client';
const RESOLVED_DEV_CLIENT = `\0${DEV_CLIENT}`;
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
const RUNTIME = /[\\/](?:node_modules[\\/](?:react|react-dom|scheduler|@tanstack[\\/](?:react-query|query-core))|(?:packages|@mnwui)[\\/](?:bridge|react)[\\/](?:src|dist)(?![\\/](?:browser|testing|locales)\.))[\\/]/;

/** `packages/` here, `node_modules/@mnwui/` in an app. */
const SDK = resolve(import.meta.dirname, '../..') + sep;
/** Code of the app, also from outside the Vite root. */
const isAppCode = (id: string) => /^[^\0?]+\.[cm]?[jt]sx?$/.test(id) && !/[\\/]node_modules[\\/]/.test(id) && !resolve(id).startsWith(SDK);

const isLocale = (tag: string) => { try { return Intl.getCanonicalLocales(tag)[0] === tag; } catch { return false; } };

type Screen = { file: string; meta: ManifestRoute };

/** How a module takes its own update, as @vitejs/plugin-react writes it. */
const ACCEPT_SELF = 'import.meta.hot.accept((nextExports)';

export function mnwui(options: MnwuiOptions = {}): Plugin[] {
  const { tabs = [], routes = [], locales = {}, bundleVersion = '0.0.0', minShellVersion = '0.1.0' } = options;
  const themeStyle = options.theme && themeCss(options.theme);
  const theme = options.theme && manifestTheme(options.theme);
  let config: ResolvedConfig;
  let adapters = new Set<string>();
  /** What the pages of the dev server know about the screens. Undefined while a screen cannot be read. */
  let served: ManifestRoute[] | undefined;
  const dir = () => resolve(config.root, options.screensDir ?? 'src/screens');
  const isScreenFile = (file: string) => resolve(file).startsWith(dir() + sep) && /\.[jt]sx?$/.test(file);

  const screenFiles = () => (existsSync(dir()) ? readdirSync(dir(), { recursive: true, encoding: 'utf8' }).map((f) => join(dir(), f)).filter(isScreenFile).sort() : []);

  function scan(): Screen[] {
    const screens = screenFiles().flatMap((file) => {
      const meta = readScreenMeta(readFileSync(file, 'utf8'), relative(config.root, file));
      return meta ? [{ file, meta }] : [];
    });
    const seen = new Map<string, string>();
    for (const { file, meta } of screens) {
      const other = seen.get(meta.pattern);
      if (other) throw new Error(`${relative(config.root, other)} と ${relative(config.root, file)} の \`route\` が、どちらも ${meta.pattern} です。片方を変えてください`);
      seen.set(meta.pattern, file);
    }
    return screens;
  }

  /** Mistakes that would only show as a screen that is not there. */
  function unreachable(screens: Screen[]): string[] {
    const folder = relative(config.root, dir());
    const known = new Set(screens.map((s) => s.file));
    const all = [...screens.map((s) => s.meta), ...routes];
    return [
      ...(all.length === 0 ? [`${folder} に画面がありません。\`export default defineScreen({ route: '/', component })\` を書いたファイルを置いてください`] : []),
      ...screenFiles().filter((file) => !known.has(file) && exportsDefault(readFileSync(file, 'utf8'), file))
        .map((file) => `${relative(config.root, file)} は画面になりません。画面にするには \`defineScreen({ route, component })\` を default export してください。部品なら ${folder} の外に置いてください`),
      ...(all.length === 0 ? [] : tabsWithoutScreen(tabs, all).map(({ title, url }) => `タブ「${title}」の \`${url}\` を開く画面がありません。\`tabs\` の \`url\` と画面の \`route\` を確かめてください`)),
    ];
  }

  const manifest = (): Manifest => ({
    version: 1, bundleVersion, minShellVersion, tabs, routes: [...scan().map((s) => s.meta), ...routes],
    ...(Object.keys(locales).length > 0 && { locales: Object.entries(locales).map(([tag, strings]) => ({ tag, strings })) }),
    ...(theme && { theme }),
  });
  const manifestText = () => JSON.stringify(manifest(), null, 2);

  const plugin: Plugin = {
    name: 'mnwui',
    // Bundles are served from the app's own origin at any path depth.
    config: (userConfig, { command }) => ({
      base: '/',
      build: {
        // The oldest iOS and Android WebView the shell starts on (MIN_CHROMIUM in WebEnvironment.kt).
        target: ['safari17', 'chrome109'],
        modulePreload: { polyfill: false },
        rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'runtime', test: RUNTIME }] } } },
      },
      optimizeDeps: {
        // Vite looks for packages from here, and cannot see the screens behind the virtual module. A package
        // found only when its screen opens would reload every page.
        entries: ['index.html', `${options.screensDir ?? 'src/screens'}/**/*.{js,jsx,ts,tsx}`],
        ...(options.jsxInJs && { rolldownOptions: { moduleTypes: { '.js': 'jsx' } } }),
      },
      // A phone has no console to look at. React greets every page with `console.info`.
      ...(command === 'serve' && userConfig.server?.forwardConsole === undefined && {
        server: { forwardConsole: { unhandledErrors: false, logLevels: ['error', 'warn', 'log'] } },
      }),
      // Vitest hands packages to Node, which cannot import the CSS of @mnwui/react.
      test: { server: { deps: { inline: [/[\\/]@mnwui[\\/]/] } } },
    } as UserConfig),
    configResolved(resolved) {
      config = resolved;
      for (const tag of Object.keys(locales)) if (!isLocale(tag)) throw new Error(`mnwui: \`${tag}\` in \`locales\` is not a language tag such as en or zh-Hant`);
    },
    buildStart() {
      const src = resolve(config.root, 'src');
      if (options.check === false || !existsSync(src)) return;
      const files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((file) => /\.[jt]sx?$/.test(file));
      adapters = adaptersIn(files.map((file) => readFileSync(join(src, file), 'utf8')));
    },
    resolveId(id) { return id === VIRTUAL ? RESOLVED : id === DEV_CLIENT ? RESOLVED_DEV_CLIENT : undefined; },
    transform: {
      // Before TypeScript and JSX are gone, so that the lines are those of the file.
      order: 'pre',
      handler(code, id) {
        if (!isAppCode(id)) return undefined;
        if (options.check !== false) {
          const file = relative(process.cwd(), id);
          const next = config.plugins.some((plugin) => plugin.name === 'mnwui:next');
          const routers = config.plugins.some((plugin) => plugin.name === 'mnwui:routers');
          const isEnvDefined = (name: string) => 'process.env' in (config.define ?? {}) || `process.env.${name}` in (config.define ?? {});
          for (const { line, message, rule } of checkModule(code, file, { next, routers, isEnvDefined, adapters })) this.warn(`${file}:${line} ${message} (${rule})`);
        }
        if (!options.jsxInJs || !id.endsWith('.js')) return undefined;
        return transformWithOxc(code, id, { lang: 'jsx', jsx: { runtime: 'automatic', development: !config.isProduction } });
      },
    },
    load(id) {
      if (id === RESOLVED_DEV_CLIENT) return browserCode('client');
      if (id !== RESOLVED) return undefined;
      served = undefined;
      const screens = scan();
      if (options.check !== false) for (const message of unreachable(screens)) this.warn(message);
      const rows = screens.map(({ file, meta }) =>
        `  { ...${JSON.stringify(meta)}, load: () => import(${JSON.stringify(file)}) },`);
      const code = `export const bundleVersion = ${JSON.stringify(bundleVersion)};\nexport const screens = [\n${rows.join('\n')}\n];\n`;
      if (config.command !== 'serve' || config.mode === 'test') return code;
      served = screens.map((s) => s.meta);
      const files = JSON.stringify(screens.map((s) => s.file));
      const urls = JSON.stringify(screens.map((s) => `/${relative(config.root, s.file).split(sep).join('/')}`));
      return `${code}
import { connect, replaced } from '${DEV_CLIENT}';
connect(screens, ${urls}, ${JSON.stringify(manifest())});
import.meta.hot?.accept(${files}, (modules) => modules.forEach((module, i) => { if (module) replaced(i, module); }));
`;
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
          ...(themeStyle ? [{ tag: 'style', children: themeStyle, injectTo: 'head' as const }] : []),
          // First, so that it is there when the app does not even start.
          ...(server ? [{ tag: 'script', attrs: { type: 'module', src: `/@id/__x00__${DEV_CLIENT}` }, injectTo: 'head-prepend' as const }] : []),
        ],
      };
    },
    generateBundle() {
      for (const { tag, titles } of untranslated(manifest())) this.warn(`no translation into ${tag} for ${titles.join(', ')}`);
      this.emitFile({ type: 'asset', fileName: MANIFEST_FILE, source: JSON.stringify({ ...manifest(), builtAt: buildTime() }, null, 2) });
    },
    hotUpdate({ type, file }) {
      if (type !== 'update' || this.environment.name !== 'client' || !isScreenFile(file)) return undefined;
      let next: ManifestRoute[];
      try { next = scan().map((s) => s.meta); } catch { return undefined; }
      if (served && JSON.stringify(next) === JSON.stringify(served)) return undefined;
      const table = this.environment.moduleGraph.getModuleById(RESOLVED);
      if (table) this.environment.moduleGraph.invalidateModule(table);
      if (!served || next.map((r) => r.pattern).join() !== served.map((r) => r.pattern).join()) {
        served = next;
        this.environment.hot.send({ type: 'full-reload' });
        return [];
      }
      served = next;
      this.environment.hot.send('mnwui:manifest', manifest());
      return undefined;
    },
    configureServer(server) {
      serveDevTools(server, (file) => file.startsWith(SDK));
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

  /** A screen exports no component, so its module would refuse each update. `virtual:mnwui/screens` takes it instead. */
  const refresh: Plugin = {
    name: 'mnwui:refresh',
    apply: 'serve',
    // After @vitejs/plugin-react, before Vite looks for `accept`.
    enforce: 'post',
    transform: (code, id) => (isScreenFile(id.split('?')[0]) && code.includes(ACCEPT_SELF) ? { code: code.replace(ACCEPT_SELF, '((nextExports)'), map: null } : undefined),
  };
  return [plugin, refresh];
}
