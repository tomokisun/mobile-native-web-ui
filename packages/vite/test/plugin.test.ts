// @vitest-environment node
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import { build, createLogger } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mnwui, type MnwuiOptions } from '../src/index.ts';
import { readScreenMeta } from '../src/screenMeta.ts';
import { untranslated } from '../src/translations.ts';

describe('readScreenMeta', () => {
  it('reads literals and top-level constants', () => {
    const meta = readScreenMeta(`
      const T = 'x';
      export default defineScreen({ route: '/a/:id', presentation: 'sheet', options: { title: T, sheetDetents: ['medium'] as const }, component: C });
    `, 'a.tsx');
    expect(meta).toEqual({ pattern: '/a/:id', presentation: 'sheet', options: { title: 'x', sheetDetents: ['medium'] } });
  });

  it('ignores modules without a screen', () => {
    expect(readScreenMeta('export default function A() { return null }', 'a.tsx')).toBeUndefined();
  });

  it('points at values that are not literals', () => {
    expect(() => readScreenMeta(`export default defineScreen({\n  route: '/a',\n  options: { title: t('x') },\n})`, 'a.tsx'))
      .toThrow('a.tsx:3: `options.title` must be a literal');
  });
});

it('lists the titles a language has no translation for', () => {
  expect(untranslated({
    version: 1, bundleVersion: '1', minShellVersion: '1',
    tabs: [{ id: 'home', title: 'ホーム', url: '/' }],
    routes: [{ pattern: '/', presentation: 'tab-root', options: { title: 'ホーム', rightButtons: [{ id: 'm', accessibilityLabel: '操作', menu: [{ id: 'd', title: '削除' }] }] } }],
    locales: [{ tag: 'ja', strings: {} }, { tag: 'en', strings: { ホーム: 'Home', 操作: 'Actions', 削除: 'Delete' } }, { tag: 'ar', strings: { ホーム: 'الرئيسية' } }],
  })).toEqual([{ tag: 'ar', titles: ['操作', '削除'] }]);
});

describe('build', () => {
  const outDir = mkdtempSync(join(tmpdir(), 'mnwui-'));
  beforeAll(() => build({
    root: join(import.meta.dirname, 'fixture'),
    configFile: false,
    logLevel: 'error',
    plugins: [react(), mnwui({
      bundleVersion: '1.2.3',
      tabs: [{ id: 'home', title: 'ホーム', url: '/', systemIcon: 'house' }],
      routes: [{ pattern: '/help/*', presentation: 'external' }],
      locales: { ja: {}, en: { ホーム: 'Home' } },
      theme: { color: '#0a7d4f' },
    })],
    build: { outDir, emptyOutDir: true },
  }));
  afterAll(() => rmSync(outDir, { recursive: true }));

  it('emits the route manifest', () => {
    const manifest = JSON.parse(readFileSync(join(outDir, 'mnwui.json'), 'utf8'));
    expect(manifest).toMatchObject({ version: 1, bundleVersion: '1.2.3', minShellVersion: '0.1.0' });
    expect(manifest.tabs).toHaveLength(1);
    expect(manifest.locales).toEqual([{ tag: 'ja', strings: {} }, { tag: 'en', strings: { ホーム: 'Home' } }]);
    expect(manifest.routes).toEqual([
      { pattern: '/', presentation: 'tab-root', options: { title: 'ホーム', largeTitle: true } },
      { pattern: '/items/:id', presentation: 'push', options: { rightButtons: [{ id: 'share', systemIcon: 'square.and.arrow.up' }] }, preload: true },
      { pattern: '/help/*', presentation: 'external' },
    ]);
  });

  it('puts the theme in the page and in the manifest', () => {
    expect(readFileSync(join(outDir, 'index.html'), 'utf8')).toContain('--mnwui-tint: #0a7d4f');
    const { theme } = JSON.parse(readFileSync(join(outDir, 'mnwui.json'), 'utf8'));
    expect(theme.ios.light.accent).toBe('#0a7d4f');
    expect(theme.android.dark.surfaceContainer).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('puts the native-feel viewport in the page once', () => {
    const html = readFileSync(join(outDir, 'index.html'), 'utf8');
    expect(html.match(/name="viewport"/g)).toHaveLength(1);
    expect(html).toContain('interactive-widget=resizes-content');
  });

  it('runs only the scripts of the bundle', () => {
    const html = readFileSync(join(outDir, 'index.html'), 'utf8');
    const policy = /http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(html)![1]!.replaceAll('&#39;', "'");
    const inline = createHash('sha256').update('window.early = 1 < 2;').digest('base64');
    expect(policy).toContain(`script-src 'self' 'wasm-unsafe-eval' 'sha256-${inline}';`);
    expect(html.indexOf('Content-Security-Policy')).toBeLessThan(html.indexOf('<script'));
  });

  it('keeps the SDK styles', () => {
    const css = readdirSync(join(outDir, 'assets')).filter((f) => f.endsWith('.css'))
      .map((f) => readFileSync(join(outDir, 'assets', f), 'utf8')).join('');
    expect(css).toContain('-webkit-touch-callout');
    expect(css).toContain('.mnwui-row');
  });

  it('puts the SDK defaults under every style of the app', () => {
    const html = readFileSync(join(outDir, 'index.html'), 'utf8');
    expect(html.indexOf('@layer mnwui;')).toBeGreaterThan(0);
    expect(html.indexOf('@layer mnwui;')).toBeLessThan(html.indexOf('rel="stylesheet"'));
  });

  it('gives each screen its own chunk', () => {
    const files = readdirSync(join(outDir, 'assets'));
    expect(files.some((f) => f.startsWith('home-'))).toBe(true);
    expect(files.some((f) => f.startsWith('item-'))).toBe(true);
  });

  it('evaluates everything screens share before a tap', () => {
    const html = readFileSync(join(outDir, 'index.html'), 'utf8');
    const files = readdirSync(join(outDir, 'assets')).filter((f) => f.endsWith('.js'));
    const loadedAtStart = files.filter((f) => html.includes(f));
    for (const screen of files.filter((f) => /^(home|item)-/.test(f))) {
      const code = readFileSync(join(outDir, 'assets', screen), 'utf8');
      const imported = files.filter((f) => f !== screen && code.includes(f));
      expect(loadedAtStart).toEqual(expect.arrayContaining(imported));
    }
  });
});

describe('screens that cannot be reached', () => {
  const root = mkdtempSync(join(import.meta.dirname, 'tmp-'));
  afterAll(() => rmSync(root, { recursive: true }));

  /** What the build of these screens warns about. */
  async function warnings(screens: Record<string, string>, options: MnwuiOptions = {}): Promise<string> {
    const app = mkdtempSync(join(root, 'app-'));
    mkdirSync(join(app, 'src/screens'), { recursive: true });
    writeFileSync(join(app, 'index.html'), '<script type="module" src="/src/main.ts"></script>');
    writeFileSync(join(app, 'src/main.ts'), `import { screens } from 'virtual:mnwui/screens'; console.log(screens);`);
    for (const [name, code] of Object.entries(screens)) writeFileSync(join(app, 'src/screens', name), code);
    const said: string[] = [];
    const customLogger = { ...createLogger(), info() {}, warn: (message: string) => void said.push(message), warnOnce: (message: string) => void said.push(message) };
    await build({ root: app, configFile: false, customLogger, plugins: [mnwui(options)] });
    return said.join('\n');
  }
  const home = `const defineScreen = (screen) => screen;\nexport default defineScreen({ route: '/', component: () => null });`;
  const tab = (url: string) => ({ id: url, title: 'アカウント', url });

  it('names a component that was meant to be a screen', async () => {
    const said = await warnings({ 'home.ts': home, 'account.ts': 'export default function Account() { return null; }', 'format.ts': 'export const yen = (n) => `${n}円`;' });
    expect(said).toContain('src/screens/account.ts は画面になりません');
    expect(said).not.toContain('format.ts');
  });

  it('names a tab without a screen', async () => {
    const said = await warnings({ 'home.ts': home }, { tabs: [tab('/?from=tab'), tab('/acount'), tab('/help/a')], routes: [{ pattern: '/help/*', presentation: 'external' }] });
    expect(said.match(/を開く画面がありません/g)).toHaveLength(1);
    expect(said).toContain('`/acount`');
  });

  it('says when there is no screen at all', async () => {
    expect(await warnings({}, { tabs: [tab('/')] })).toMatch(/^.*src\/screens に画面がありません.*$/);
    expect(await warnings({}, { check: false })).toBe('');
  });
});
