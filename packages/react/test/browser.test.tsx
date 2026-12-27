import { expect, it, vi } from 'vitest';
import { defineScreen, startApp, useScreenLifecycle } from '../src/index.ts';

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
