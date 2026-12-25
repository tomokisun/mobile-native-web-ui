import { on, type OpenResult } from '@mnwui/bridge';

const waiting = new Map<string, (result: any) => void>();

/** Follows an opened screen until it closes and resolves with its result. */
export async function opened<T>(open: Promise<OpenResult | undefined>): Promise<T | undefined> {
  const screenId = (await open)?.screenId;
  if (!screenId) return undefined;
  return new Promise((resolve) => waiting.set(screenId, resolve));
}

export function startResults(): void {
  on('navigation.result', ({ screenId, result }) => {
    waiting.get(screenId)?.(result);
    waiting.delete(screenId);
  });
}
