import { expect, it } from 'vitest';
import { installBrowserShell } from '../src/browser.ts';
import { native, supports } from '../src/index.ts';

it('stands in for the modules of the app too', async () => {
  installBrowserShell({ handlers: { everything: { make: () => ({ name: 'browser' }) } } });
  await expect(native.everything.make()).resolves.toEqual({ name: 'browser' });
  expect(supports('everything.make')).toBe(true);
  expect(supports('everything.take')).toBe(false);
  expect(supports('ui.alert')).toBe(true);
});
