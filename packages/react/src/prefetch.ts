import { native, supports, type Presentation } from '@mnwui/bridge';

/** By then a finger that scrolls has usually moved on. */
const PRESS_DELAY = 40;

let run: (url: string) => boolean = () => false;
let pressed: ReturnType<typeof setTimeout> | undefined;

/** Installed by the runtime, which knows the routes. It tells whether the route has `preload`. */
export function onPrefetch(prefetch: (url: string) => boolean): void {
  run = prefetch;
}

/**
 * Starts on a route with `preload` when a finger lands on a link to it: its loader at once, and
 * the whole screen when the finger stays. A tap takes about 100 ms to finish.
 */
export function prefetch(url: string, presentation?: Presentation): void {
  letGo();
  if (!run(url) || !supports('navigation.prepare')) return;
  addEventListener('pointercancel', letGo, { once: true });
  addEventListener('pointerup', letGo, { once: true });
  pressed = setTimeout(() => native.navigation.prepare({ url, presentation }).catch(() => {}), PRESS_DELAY);
}

function letGo(): void {
  clearTimeout(pressed);
}
