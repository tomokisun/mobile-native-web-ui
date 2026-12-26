import { queryClient, useRoute } from '@mnwui/react';
import { useMemo } from 'react';
import { useScreenPlace } from '../place.ts';

type NavigateOptions = { scroll?: boolean };

const resolve = (href: string, from: string) => {
  const url = new URL(href, new URL(from, 'https://mnwui.invalid'));
  return url.pathname + url.search + url.hash;
};

export function useRouter() {
  const [{ url }, { go, back }] = useScreenPlace();
  return useMemo(() => ({
    push: (href: string, _options?: NavigateOptions) => void go({ url: resolve(href, url) }),
    replace: (href: string, _options?: NavigateOptions) => void go({ url: resolve(href, url) }, { replace: true }),
    back,
    forward() {},
    /** There is no server render to ask for again, so this fetches the queries on the screen. */
    refresh: () => void queryClient.invalidateQueries(),
    /** Screens are in the app already. */
    prefetch() {},
  }), [url, go, back]);
}

const useUrl = () => new URL(useScreenPlace()[0].url, 'https://mnwui.invalid');

export const usePathname = (): string => useUrl().pathname;

export function useSearchParams(): URLSearchParams {
  const { search } = useUrl();
  return useMemo(() => new URLSearchParams(search), [search]);
}

export const useParams = <T extends Record<string, string | string[]> = Record<string, string | string[]>>(): T => useRoute().params as unknown as T;
