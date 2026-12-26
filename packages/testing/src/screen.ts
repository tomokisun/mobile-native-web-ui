import * as React from 'react';
import { TestScreen, type MountOptions } from './mount.ts';

export type { OpenedScreen } from './mount.ts';
export type { NativeCall } from './device.ts';
export type { TestScreen };
export type OpenScreenOptions = MountOptions;

let current: TestScreen | undefined;
let depth = 0;

/** `act` complains unless the environment says that it is a test. */
async function batch<T>(work: () => Promise<T>): Promise<T> {
  const scope = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  // Nested calls are part of the outer one.
  if (depth > 0) return work();
  const before = scope.IS_REACT_ACT_ENVIRONMENT;
  scope.IS_REACT_ACT_ENVIRONMENT = true;
  depth++;
  try {
    let value!: T;
    await React.act(async () => { value = await work(); });
    return value;
  } finally {
    depth--;
    scope.IS_REACT_ACT_ENVIRONMENT = before;
  }
}

/**
 * Draws the screen at `url` in the DOM of the test, as the app would. Rejects with the
 * `loader_failed` or `render_failed` that would bring up the shell's error view.
 */
export async function openScreen(url: string, options: OpenScreenOptions = {}): Promise<TestScreen> {
  closeScreen();
  const root = Object.assign(document.createElement('div'), { id: 'root' });
  document.body.replaceChildren(root);
  const screen = new TestScreen(url, options, { batch, onMissing: 'fail' });
  current = screen;
  await screen.mount();
  return screen;
}

/** Takes the screen down and gives `fetch` back. Runs by itself after each test when `afterEach` is global. */
export function closeScreen(): void {
  current?.unmount();
  current = undefined;
  document.getElementById('root')?.remove();
}

const { afterEach } = globalThis as { afterEach?: (run: () => void) => void };
if (typeof afterEach === 'function') afterEach(closeScreen);
