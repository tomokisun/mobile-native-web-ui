import { on, type OpenResult } from '@mnwui/bridge';

const waiting = new Map<string, (result: any) => void>();

/** Follows an opened screen until it closes and resolves with its result. */
export async function opened<T>(open: Promise<OpenResult | undefined>): Promise<T | undefined> {
  const screenId = (await open)?.screenId;
  if (!screenId) return undefined;
  return new Promise((resolve) => waiting.set(screenId, resolve));
}

let shown: Promise<void> = Promise.resolve();

/** Resolves once the shell has shown this screen, and at once if it already has. */
export const appeared = (): Promise<void> => shown;

export function startResults(): void {
  shown = new Promise((resolve) => { on('screen.appear', () => resolve()); });
  on('navigation.result', ({ screenId, result }) => {
    waiting.get(screenId)?.(result);
    waiting.delete(screenId);
  });
}
