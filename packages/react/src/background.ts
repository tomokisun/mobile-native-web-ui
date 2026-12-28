import { emit } from '@mnwui/bridge';

/**
 * Tells the iOS shell the page's background, so the area behind the bars continues it.
 * WebKit itself reports no colour for a WebView that lets the native view show through.
 */
export function reportBackground(signal?: AbortSignal): void {
  const scheme = matchMedia('(prefers-color-scheme: dark)');
  const report = () => {
    const color = hex(document.body) ?? hex(document.documentElement);
    if (color) emit('screen.background', { color, dark: scheme.matches });
  };
  report();
  scheme.addEventListener('change', report, { signal });
}

/** Nothing for a background that is not opaque. */
function hex(element: Element): string | undefined {
  const rgb = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(getComputedStyle(element).backgroundColor);
  return rgb ? `#${rgb.slice(1).map((n) => Number(n).toString(16).padStart(2, '0')).join('')}` : undefined;
}
