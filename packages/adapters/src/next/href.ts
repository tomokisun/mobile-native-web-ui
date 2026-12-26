export type Href = string | { pathname?: string | null; query?: string | Record<string, unknown> | null; search?: string; hash?: string };

/** `next/link` and `router.push` also take an object. `[id]` in its path is filled in from the query. */
export function toUrl(href: Href): string {
  if (typeof href === 'string') return href;
  const query = new URLSearchParams();
  const values: Record<string, unknown> = typeof href.query === 'string' ? Object.fromEntries(new URLSearchParams(href.query)) : { ...href.query };
  const pathname = (href.pathname ?? '').replace(/\[(?:\.\.\.)?(\w+)\]/g, (whole, name: string) => {
    if (values[name] === undefined) return whole;
    const value = values[name];
    delete values[name];
    return [value].flat().map((part) => encodeURIComponent(String(part))).join('/');
  });
  for (const [key, value] of Object.entries(values)) {
    for (const item of [value].flat()) if (item !== undefined && item !== null) query.append(key, String(item));
  }
  const search = href.search ?? (query.size > 0 ? `?${query}` : '');
  return pathname + (search && !search.startsWith('?') ? `?${search}` : search) + (href.hash ?? '');
}
