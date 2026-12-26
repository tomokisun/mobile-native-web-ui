import type { Json } from '@mnwui/bridge/contract';
import type { ReactNode } from 'react';
import { Router, type BaseLocationHook, type BaseSearchHook } from 'wouter';
import { useScreenPlace } from './place.ts';

const useScreenLocation: BaseLocationHook = () => {
  const [{ url }, { go }] = useScreenPlace();
  const navigate = (to: string, { replace, state }: { replace?: boolean; state?: Json } = {}) => void go({ url: to, state }, { replace });
  return [url.split(/[?#]/)[0], navigate];
};
const useScreenSearch: BaseSearchHook = () => new URL(useScreenPlace()[0].url, 'https://mnwui.invalid').search.slice(1);

/** Put it around the routes. Going to another path opens a native screen. */
export function ScreenRouter({ children, base }: { children: ReactNode; base?: string }) {
  return <Router base={base} hook={useScreenLocation} searchHook={useScreenSearch}>{children}</Router>;
}
