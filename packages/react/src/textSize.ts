/** What `-apple-system-body` is at the text size iOS comes with. */
const BODY = 17;

/**
 * Text in `em` follows the text size of iOS through the font of the body. `rem` counts from the root,
 * which does not follow, and most CSS frameworks use it. Android scales every text by itself.
 */
export function startTextSize(signal: AbortSignal): void {
  const root = document.documentElement;
  const own = parseFloat(getComputedStyle(root).fontSize);
  const probe = document.createElement('div');
  probe.dataset.mnwuiTextSize = '';
  probe.ariaHidden = 'true';
  // WebKit only looks for new sizes when it draws, and nothing of the probe is drawn. A transition makes it.
  probe.style.cssText = 'font:-apple-system-body;position:absolute;width:1em;height:0;visibility:hidden;pointer-events:none;transition:font-size 1ms!important';
  const apply = () => {
    const size = probe.offsetWidth / BODY;
    root.style.fontSize = size > 0 && size !== 1 ? `${own * size}px` : '';
  };
  document.body.append(probe);
  // It grows as soon as the user picks another size. Inside the callback a change that resizes the rest
  // of the page raises an error.
  const observer = new ResizeObserver(() => void setTimeout(apply));
  observer.observe(probe);
  signal.addEventListener('abort', () => {
    observer.disconnect();
    probe.remove();
    root.style.fontSize = '';
  });
  apply();
}
