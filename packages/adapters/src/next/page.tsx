import { useRoute } from '@mnwui/react';
import { useMemo, type ComponentType, type ReactElement, type ReactNode } from 'react';
import { useScreenPlace } from '../place.ts';

type Values = Record<string, string | string[]>;

/** Next.js 15 and later pass promises, and older pages read the values directly. This is both. */
const settled = (value: Values) => Object.assign(Promise.resolve(value), { status: 'fulfilled', value }, value);

/** Turns a client `page.tsx` into the component of a screen, with its `params` and `searchParams`. */
export function nextPage(Page: ComponentType<any> & { getLayout?(page: ReactElement): ReactNode }): ComponentType {
  return function NextPage() {
    const { params } = useRoute();
    const [{ url }] = useScreenPlace();
    const { search } = new URL(url, 'https://mnwui.invalid');
    const props = useMemo(() => ({
      params: settled(params), searchParams: settled(Object.fromEntries(new URLSearchParams(search))),
    }), [params, search]);
    // The usual way to give a page of the Pages Router a layout of its own.
    const page = <Page {...props} />;
    return Page.getLayout ? Page.getLayout(page) : page;
  };
}
