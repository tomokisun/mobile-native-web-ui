import type { AnchorHTMLAttributes } from 'react';
import type { Presentation } from '@mnwui/bridge';
import { useNavigation } from '../hooks.ts';
import { prefetch } from '../prefetch.ts';

export interface LinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  to: string;
  presentation?: Presentation;
}

export function Link({ to, presentation, onClick, onPointerDown, ...rest }: LinkProps) {
  const nav = useNavigation();
  return (
    <a
      draggable={false}
      {...rest}
      href={to}
      onPointerDown={(event) => {
        onPointerDown?.(event);
        prefetch(to, presentation);
      }}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented) return;
        event.preventDefault();
        void nav.push(to, { presentation });
      }}
    />
  );
}
