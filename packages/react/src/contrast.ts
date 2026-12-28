/** Follows "Increase Contrast" of the system, unless `index.html` asks for more contrast at all times. */
export function startContrast(signal: AbortSignal): void {
  const root = document.documentElement;
  if (root.dataset.contrast) return;
  const query = matchMedia('(prefers-contrast: more)');
  const apply = () => { if (query.matches) root.dataset.contrast = 'more'; else delete root.dataset.contrast; };
  query.addEventListener('change', apply, { signal });
  signal.addEventListener('abort', () => { delete root.dataset.contrast; });
  apply();
}
