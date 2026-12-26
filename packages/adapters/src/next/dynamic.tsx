import { Suspense, lazy, type ComponentType } from 'react';

type Module<P> = ComponentType<P> | { default: ComponentType<P> };
interface DynamicOptions { loading?: ComponentType<any>; ssr?: boolean }

/** `next/dynamic` as `React.lazy` with its loading component around it. */
export default function dynamic<P extends object>(load: () => Promise<Module<P>>, { loading: Loading }: DynamicOptions = {}): ComponentType<P> {
  const Component = lazy(async () => {
    const module = await load();
    return 'default' in module ? module : { default: module };
  }) as unknown as ComponentType<P>;
  return (props) => <Suspense fallback={Loading ? <Loading isLoading pastDelay /> : null}><Component {...props} /></Suspense>;
}
