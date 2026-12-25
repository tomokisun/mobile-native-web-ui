export type Route = { name: 'list'; n: number } | { name: 'detail'; id: string; delay: number } | { name: 'notFound'; path: string };

export function matchRoute(url: string): Route {
  // A special-scheme base: Chromium rejects relative URLs against custom schemes such as app://.
  const u = new URL(url, 'https://screen.invalid');
  const q = (k: string, d: number) => Number(u.searchParams.get(k) ?? d);
  if (u.pathname === '/list') return { name: 'list', n: q('n', 200) };
  const m = u.pathname.match(/^\/detail\/([^/]+)$/);
  if (m) return { name: 'detail', id: decodeURIComponent(m[1]), delay: q('delay', 0) };
  return { name: 'notFound', path: u.pathname };
}
