/**
 * WebKit adds the area of the home indicator to the viewport while a page is scrolled away from its
 * end, so `bottom: 0` moves under the indicator. `--mnwui-bottom-inset` is the height it added.
 */
export function followHomeIndicator(signal?: AbortSignal): void {
  const page = document.documentElement;
  let current = -1;
  const update = () => {
    // The keyboard covers the indicator.
    const isCovered = (window.visualViewport?.height ?? innerHeight) <= page.clientHeight;
    const inset = isCovered ? 0 : Math.max(0, innerHeight - page.clientHeight);
    if (inset !== current) page.style.setProperty('--mnwui-bottom-inset', `${current = inset}px`);
  };
  addEventListener('resize', update, { signal });
  window.visualViewport?.addEventListener('resize', update, { signal });
  signal?.addEventListener('abort', () => page.style.removeProperty('--mnwui-bottom-inset'));
  update();
}
