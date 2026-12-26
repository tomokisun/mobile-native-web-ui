let run: (url: string) => void = () => {};

/** Installed by the runtime, which knows the routes. */
export function onPrefetch(prefetch: (url: string) => void): void {
  run = prefetch;
}

/**
 * Starts the loader of a route with `preload` when a finger lands on a link to it. A tap takes
 * about 100 ms to finish, so the data is on its way by the time the next WebView asks for it.
 */
export const prefetch = (url: string): void => run(url);
