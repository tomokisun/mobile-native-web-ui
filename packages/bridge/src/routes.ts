export type RouteMatch<R> = { route: R; params: Record<string, string> };

const split = (path: string) => path.split('/').filter(Boolean);

/**
 * Picks the most specific pattern: at the first differing segment a literal beats
 * `:param`, and `:param` beats a trailing `*`. The shells use the same rules, and
 * packages/bridge/fixtures/routes.json is the test all three share.
 */
export function matchRoute<R extends { pattern: string }>(routes: readonly R[], path: string): RouteMatch<R> | undefined {
  const segments = split(path);
  let best: { route: R; params: Record<string, string>; rank: string } | undefined;
  for (const route of routes) {
    const found = matchPattern(route.pattern, segments);
    if (found && (!best || found.rank > best.rank)) best = { route, ...found };
  }
  return best && { route: best.route, params: best.params };
}

function matchPattern(pattern: string, segments: string[]): { params: Record<string, string>; rank: string } | undefined {
  const parts = split(pattern);
  const params: Record<string, string> = {};
  let rank = '';
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (part === '*') {
      params['*'] = segments.slice(i).map(decode).join('/');
      return { params, rank: rank + '1' };
    }
    if (i >= segments.length) return undefined;
    if (part[0] === ':') {
      params[part.slice(1)] = decode(segments[i]);
      rank += '2';
    } else if (part === decode(segments[i])) {
      rank += '3';
    } else {
      return undefined;
    }
  }
  return parts.length === segments.length ? { params, rank: rank + '4' } : undefined;
}

function decode(segment: string): string {
  try { return decodeURIComponent(segment); } catch { return segment; }
}
