/** The few symbols the samples use, drawn for this page. */
const PATHS: Record<string, string> = {
  plus: 'M12 5v14M5 12h14',
  xmark: 'M6 6l12 12M18 6L6 18',
  'chevron.left': 'M15 5l-7 7 7 7',
  checkmark: 'M5 12.5l4.5 4.5L19 7.5',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  house: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  cart: 'M3 4h3l2.5 11h9.5l2-8H7M9.5 19.5h.01M17 19.5h.01',
  'ellipsis.circle': 'M12 3a9 9 0 100 18 9 9 0 000-18zM8 12h.01M12 12h.01M16 12h.01',
};

export function icon(name?: string): SVGElement | undefined {
  if (!name || !PATHS[name]) return undefined;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', PATHS[name]);
  svg.append(path);
  return svg;
}
