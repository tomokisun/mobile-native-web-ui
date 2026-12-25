import { handle, on } from '@mnwui/bridge';

/** The last registered handler wins; unmounting restores the one before it. */
class HandlerStack<F> {
  private entries = new Map<object, F>();
  set(owner: object, handler: F | undefined): void {
    if (handler) this.entries.set(owner, handler);
    else this.entries.delete(owner);
  }
  get current(): F | undefined {
    return [...this.entries.values()].at(-1);
  }
}

export const backGuard = new HandlerStack<() => boolean | Promise<boolean>>();
export const refreshHandler = new HandlerStack<() => void | Promise<void>>();
export const buttonHandlers = new Map<string, (menuItemId?: string) => void>();

export function startScreenHandlers(refetchLoader: () => Promise<void>): void {
  on('screen.buttonPress', ({ id, menuItemId }) => buttonHandlers.get(id)?.(menuItemId));
  handle('screen', 'confirmBack', async () => ({ allow: (await backGuard.current?.()) ?? true }));
  handle('screen', 'refresh', async () => { await (refreshHandler.current ?? refetchLoader)(); });
}
