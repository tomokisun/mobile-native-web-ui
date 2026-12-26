import { createContext, useContext, type HTMLAttributes } from 'react';
import { cx } from './cx.ts';

export const InList = createContext(false);

/** What holds a row. Only inside a `List` is it a list item to screen readers. */
export function ListItem({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  const inList = useContext(InList);
  return <div role={inList ? 'listitem' : undefined} {...rest} className={cx('mnwui-row-item', className)} />;
}
