import { useRoute } from '@mnwui/react';
import { useMemo } from 'react';
import { useScreenPlace } from '../place.ts';
import { toUrl, type Href } from './href.ts';
import { useRouter as useAppRouter } from './navigation.ts';

const events = { on() {}, off() {}, emit() {} };

/** The router of the pages directory. */
export function useRouter() {
  const { push, replace, back, refresh, prefetch } = useAppRouter();
  const { pattern, params } = useRoute();
  const [{ url }] = useScreenPlace();
  return useMemo(() => {
    const { pathname, searchParams } = new URL(url, 'https://mnwui.invalid');
    const query: Record<string, string | string[]> = {};
    for (const key of new Set(searchParams.keys())) {
      const values = searchParams.getAll(key);
      query[key] = values.length > 1 ? values : values[0];
    }
    const to = (go: (href: string) => void) => async (href: Href, _as?: Href, _options?: object) => {
      // Without a path it changes the query of this one.
      go(toUrl(typeof href === 'object' && !href.pathname ? { ...href, pathname } : href));
      return true;
    };
    return {
      push: to(push), replace: to(replace), back, prefetch: async () => {}, reload: refresh,
      query: { ...query, ...params },
      pathname: pattern.replace(/:(\w+)/g, '[$1]'),
      asPath: url, route: pattern, basePath: '', isReady: true, isFallback: false, isPreview: false, events,
      beforePopState() {},
    };
  }, [url, pattern, params, push, replace, back, refresh, prefetch]);
}

export default { events };
