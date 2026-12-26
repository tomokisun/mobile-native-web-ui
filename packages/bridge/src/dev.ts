import type { ManifestRoute, ScreenOptions, WebEvents } from './contract.ts';
import type { Envelope, WebTopic } from './envelope.ts';

/**
 * What the Vite dev server of `@mnwui/vite` puts into the page. Builds never contain it, so
 * everything that only helps during development hangs on its presence.
 */
export interface DevClient {
  /** Sees every envelope. `from` is the side that sent it. */
  trace(from: 'web' | 'native', envelope: Envelope): void;
  /** Called before the runtime reports ready. */
  start(runtime: DevRuntime): void;
  /** The page was given a screen. `route` is missing when none matches. */
  opened(url: string, route?: ManifestRoute): void;
  /** Shows an error of that screen in the page. */
  failed(error: unknown): void;
}

export interface DevRuntime {
  /** Called before the code changes. What the page holds now comes back if the new code breaks it. */
  keep(): void;
  /** Draws the screen again with the code there is now, keeping its state where React can. Rejects when that fails. */
  update(): Promise<void>;
  setOptions(options: ScreenOptions): void;
  emit<T extends WebTopic>(topic: T, payload: WebEvents[T]): void;
}

declare global {
  interface Window { __MNWUI_DEV__?: DevClient }
}

export const devClient = (): DevClient | undefined => (typeof window === 'undefined' ? undefined : window.__MNWUI_DEV__);
