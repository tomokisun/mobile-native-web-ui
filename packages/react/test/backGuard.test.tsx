import { installTestShell } from '@mnwui/bridge/testing';
import { act, useState } from 'react';
import { expect, it } from 'vitest';
import { defineScreen, startApp, useScreenOptions } from '../src/index.ts';

it('keeps the back guard until the last component that asked for it is gone', async () => {
  const guards: boolean[] = [];
  const Guard = () => { useScreenOptions({ onBack: () => false }); return null; };
  let hide!: (count: number) => void;
  const shell = installTestShell({ navigation: { setBackGuard: ({ enabled }) => void guards.push(enabled) } }, { platform: 'ios' });
  const screen = defineScreen({
    route: '/items/:id',
    component: () => {
      const [count, setCount] = useState(2);
      hide = setCount;
      return <>{Array.from({ length: count }, (_, i) => <Guard key={i} />)}</>;
    },
  });
  document.body.innerHTML = '<div id="root"></div>';
  await startApp({ screens: [{ pattern: screen.route, presentation: 'push', load: async () => ({ default: screen }) }] });
  await shell.request('screen', 'render', { screenId: 's1', url: '/items/7', presentation: 'push', store: {} });
  await act(async () => hide(1));
  expect(guards.at(-1)).toBe(true);
  expect(await shell.request('screen', 'confirmBack', {})).toMatchObject({ value: { allow: false } });
  await act(async () => hide(0));
  expect(guards.at(-1)).toBe(false);
});
