import { on } from '@mnwui/bridge';
import { onlineManager } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';

/** Lets the shell say whether there is a connection. Pages of a custom scheme cannot trust `navigator.onLine`. */
export function startOnline(): void {
  onlineManager.setEventListener(() => undefined);
  on('app.network', ({ online }) => onlineManager.setOnline(online));
}

const subscribe = (listener: () => void) => onlineManager.subscribe(listener);
const isOnline = () => onlineManager.isOnline();

/** False when the device surely has no connection. True does not promise that a server answers. */
export const useOnline = (): boolean => useSyncExternalStore(subscribe, isOnline);
