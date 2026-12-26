// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { adaptersIn, checkModule, type CheckOptions } from '../src/check.ts';

const rules = (code: string, options?: CheckOptions) => checkModule(code, 'a.tsx', options).map((f) => `${f.line} ${f.rule}`);

describe('checkModule', () => {
  it('finds reads of the page URL', () => {
    expect(rules('const a = location.pathname;\nconst b = window.location.search;\nconst { hash } = window.location;\nnew URL(window?.location!.href);\nlocation.pathname.length;'))
      .toEqual(['1 url', '2 url', '3 url', '4 url', '5 url']);
  });

  it('leaves names the module declares alone', () => {
    expect(rules(`
      import { useLocation } from 'react-router';
      export function A() { const location = useLocation(); return <p title={location.pathname}>{location.search}</p>; }
      export const B = ({ location, history }: { location: Location; history: any }) => { history.go(-1); return location.href; };
      function c(items: any[]) { for (const { location } of items) console.log(location.hash); }
      const d = { location: 1, history: 2 }; d.location; d.history;
      interface E { location: Location }
    `)).toEqual([]);
  });

  it('ends a scope where it ends', () => {
    expect(rules('{ const location = f(); location.href; }\nlocation.href;')).toEqual(['2 url']);
  });

  it('allows going somewhere by assignment', () => {
    expect(rules("location.href = '/items/1';")).toEqual([]);
  });

  it('finds routers that look at the page URL', () => {
    expect(rules("import { BrowserRouter, Link } from 'react-router-dom';")).toEqual(['1 router']);
    expect(rules("import { createBrowserRouter } from 'react-router';\nimport { ScreenRouterProvider } from '@mnwui/adapters/react-router';")).toEqual([]);
    expect(rules("import { Link, useNavigate } from 'react-router-dom';")).toEqual([]);
    expect(rules("import type { BrowserRouter } from 'react-router';")).toEqual([]);
  });

  it('knows what the Next.js adapter covers', () => {
    const code = "import Link from 'next/link';\nimport { cookies } from 'next/headers';\nconst a = process.env.NEXT_PUBLIC_A;";
    expect(rules(code)).toEqual(['1 next', '2 server', '3 env']);
    expect(rules(code, { next: true, isEnvDefined: (name) => name.startsWith('NEXT_PUBLIC_') })).toEqual(['2 server']);
  });

  it('finds what the app does not have', () => {
    expect(rules(`document.cookie = 'a=1';
navigator.serviceWorker.register('/sw.js');
new Notification('x');
addEventListener('popstate', f); window.addEventListener('popstate', f);
const img = require('./a.png');
process.env.REACT_APP_API;
history.back();`)).toEqual(['1 cookie', '2 service-worker', '3 notification', '4 history', '5 require', '6 env', '7 history']);
  });

  it('finds windows that would be screens', () => {
    expect(rules("window.open('#/reader');\nwindow.open(`/items/${id}`);\nwindow.open('https://example.com');\nopen('/mine');")).toEqual(['1 history', '2 history']);
  });

  it('allows asking whether something is there', () => {
    expect(rules("if ('serviceWorker' in navigator && typeof Notification !== 'undefined' && process.env.NODE_ENV) f();")).toEqual([]);
  });

  it('can be told to be quiet', () => {
    expect(rules('// mnwui-ignore: the web build\nlocation.pathname;\nlocation.search; // mnwui-ignore')).toEqual([]);
  });

  it('finds an API at a path of the web app', () => {
    const code = "fetch('/api/items');\nfetch(`/api/items/${id}`);\naxios.get('/api');\naxios.create({ baseURL: '/api' });\nfetch('https://a.example');\nfetch('//a.example');\nfetch(url);";
    expect(rules(code)).toEqual(['1 api', '2 api', '3 api', '4 api']);
    expect(rules(code, { adapters: adaptersIn(["import { connectApi } from '@mnwui/adapters/api';"]) })).toEqual([]);
  });

  it('warns about a query client of its own', () => {
    const code = "import { QueryClient } from '@tanstack/react-query';";
    expect(rules(code)).toEqual(['1 queries']);
    expect(rules(`${code}\nimport { shareQueries } from '@mnwui/adapters/queries';`)).toEqual([]);
  });

  it('warns about stores that are not shared', () => {
    const [finding] = checkModule("import { create } from 'zustand';", 'a.ts');
    expect(finding).toMatchObject({ rule: 'store', severity: 'warning' });
  });
});
