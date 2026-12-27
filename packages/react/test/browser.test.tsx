import { native } from '@mnwui/bridge';
import { installBrowserShell } from '@mnwui/bridge/browser';
import { expect, it, vi } from 'vitest';
import { authFetch, defineScreen, startApp, useScreenLifecycle } from '../src/index.ts';

it('tells a screen in a plain browser that it appeared and disappeared', async () => {
  const seen: string[] = [];
  const screen = defineScreen({
    route: location.pathname,
    component: function Page() {
      useScreenLifecycle({
        onAppear: () => seen.push('appear'), onFocus: () => seen.push('focus'),
        onBlur: () => seen.push('blur'), onDisappear: () => seen.push('disappear'),
      });
      return null;
    },
  });
  document.body.innerHTML = '<div id="root"></div>';
  await startApp({ screens: [{ pattern: screen.route, presentation: 'push', load: async () => ({ default: screen }) }] });
  await vi.waitFor(() => expect(seen).toEqual(['appear', 'focus']));
  dispatchEvent(new Event('pagehide'));
  await vi.waitFor(() => expect(seen).toEqual(['appear', 'focus', 'blur', 'disappear']));
});

it('sends the token of the developer while logged in, and none after logout', async () => {
  const sent: (string | null)[] = [];
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    sent.push(new Headers(init.headers).get('Authorization'));
    return new Response();
  });
  installBrowserShell({ accessToken: () => ({ token: 'dev' }) });
  await authFetch('/me');
  await native.session.login();
  await authFetch('/me');
  await native.session.logout();
  await authFetch('/me');
  vi.unstubAllGlobals();
  expect(sent).toEqual([null, 'Bearer dev', null]);
});

it('shows the tabs of the manifest, except over a modal', async () => {
  const tabs = [{ id: 'home', title: 'ホーム', url: '/home' }, { id: 'here', title: '設定', url: location.pathname }];
  const links = () => [...document.querySelectorAll('[data-mnwui-browser-tabs] a')].map((a) => [a.textContent, a.getAttribute('href'), a.getAttribute('aria-current')]);
  document.body.innerHTML = '';
  installBrowserShell({ tabs, locales: [{ tag: 'en', strings: { ホーム: 'Home' } }] });
  await native.navigation.setTabBadge({ id: 'home', text: '3' });
  expect(links()).toEqual([['Home 3', '/home', null], ['設定', location.pathname, 'page']]);
  await expect(native.navigation.switchTab({ id: 'none' })).rejects.toMatchObject({ code: 'bad_params' });
  document.body.innerHTML = '';
  installBrowserShell({ tabs, routeFor: () => ({ presentation: 'modal' }) });
  expect(links()).toEqual([]);
});
