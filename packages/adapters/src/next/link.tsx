import type { AnchorHTMLAttributes, Ref } from 'react';
import { toUrl, type Href } from './href.ts';
import { useRouter } from './navigation.ts';

export type { Href };
export interface LinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  href: Href;
  as?: Href;
  replace?: boolean;
  scroll?: boolean;
  shallow?: boolean;
  prefetch?: boolean | 'auto' | null;
  passHref?: boolean;
  legacyBehavior?: boolean;
  locale?: string | false;
  onNavigate?: (event: { preventDefault(): void }) => void;
  ref?: Ref<HTMLAnchorElement>;
}

export default function Link({ href, as, replace, scroll: _s, shallow: _h, prefetch: _p, passHref: _r, legacyBehavior: _l, locale: _o, onNavigate, onClick, ...rest }: LinkProps) {
  const router = useRouter();
  const url = toUrl(as ?? href);
  return (
    <a
      draggable={false}
      {...rest}
      href={url}
      onClick={(event) => {
        onClick?.(event);
        // Other sites and `mailto:` are for the shell.
        if (event.defaultPrevented || rest.target === '_blank' || /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(url)) return;
        event.preventDefault();
        let stopped = false;
        onNavigate?.({ preventDefault: () => { stopped = true; } });
        if (!stopped) router[replace ? 'replace' : 'push'](url);
      }}
    />
  );
}
