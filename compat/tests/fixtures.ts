import { expect, test as base } from '@playwright/test';
import { NativeShell } from './shell.ts';

/** Every screen has to draw and run without an error. */
export const test = base.extend<{ shell: NativeShell }>({
  shell: async ({ context, baseURL }, use) => {
    const shell = new NativeShell(context, baseURL!);
    await use(shell);
    expect(shell.errors).toEqual([]);
  },
});

export { expect };
