<<<<<<< HEAD
import type { HTMLAttributes, ReactNode } from 'react';
import { useNavigation } from '../hooks.ts';
import { prefetch } from '../prefetch.ts';
=======
import { Children, isValidElement, useContext, useId, useMemo, useState, type HTMLAttributes, type ReactNode } from 'react';
import { useLatest, useNavigation } from '../hooks.ts';
>>>>>>> origin/main
import { cx } from './cx.ts';
import { InList } from './ListItem.tsx';
import { ReorderContext, ReorderHandle } from './reorder.tsx';
import { SwipeRow, type RowAction } from './swipe.tsx';

export interface ListProps extends HTMLAttributes<HTMLDivElement> {
  /** Rows reach the screen edges instead of sitting in rounded groups. */
  plain?: boolean;
}

function ListRoot({ plain, className, children, ...rest }: ListProps) {
  // With sections, each of them is a list. A list may not hold their headers.
  const sectioned = Children.toArray(children).some((child) => isValidElement(child) && child.type === Section);
  return (
    <InList.Provider value={true}>
      <div role={sectioned ? undefined : 'list'} {...rest} className={cx('mnwui-list', plain && 'mnwui-list-plain', className)}>{children}</div>
    </InList.Provider>
  );
}

export interface SectionProps {
  header?: ReactNode;
  footer?: ReactNode;
  /**
   * Gives each row a handle to drag it by. Change the order at once: the rows are drawn
   * as `children` say when this returns.
   */
  onMove?: (from: number, to: number) => void;
  children?: ReactNode;
}

function Section({ header, footer, onMove, children }: SectionProps) {
  const headerId = useId();
  /** Where a row went, for screen readers. */
  const [said, announce] = useState('');
  const latest = useLatest(onMove);
  const reorder = useMemo(() => ({ move: (from: number, to: number) => latest.current?.(from, to), announce }), [latest]);
  return (
    <section className="mnwui-section">
      {header && <h2 id={headerId} className="mnwui-section-header">{header}</h2>}
      <ReorderContext.Provider value={onMove && reorder}>
        <div role="list" aria-labelledby={header ? headerId : undefined} className="mnwui-group">{children}</div>
      </ReorderContext.Provider>
      {onMove && <span role="status" className="mnwui-unseen">{said}</span>}
      {footer && <p className="mnwui-section-footer">{footer}</p>}
    </section>
  );
}

export interface RowProps {
  children: ReactNode;
  subtitle?: ReactNode;
  /** Trailing text, such as a current value. */
  detail?: ReactNode;
  leading?: ReactNode;
  /** Trailing control, such as a Switch. */
  accessory?: ReactNode;
  /** Opens a route and shows a chevron on iOS. */
  to?: string;
  onPress?: () => void;
  destructive?: boolean;
  disabled?: boolean;
  /** Shown by a swipe to the left. A long swipe runs the first one. Not while the rows can be moved. */
  actions?: RowAction[];
}

function Row({ children, subtitle, detail, leading, accessory, to, onPress, destructive, disabled, actions }: RowProps) {
  const nav = useNavigation();
  const movable = useContext(ReorderContext) !== undefined;
  const press = onPress ?? (to === undefined ? undefined : () => void nav.push(to));
  const content = (
    <>
      {leading && <span className="mnwui-row-leading">{leading}</span>}
      <span className="mnwui-row-body">
        <span className="mnwui-row-title">{children}</span>
        {subtitle && <span className="mnwui-row-subtitle">{subtitle}</span>}
      </span>
      {detail !== undefined && <span className="mnwui-row-detail">{detail}</span>}
      {accessory}
      {to !== undefined && <span className="mnwui-chevron" aria-hidden />}
    </>
  );
  const className = cx('mnwui-row', destructive && 'mnwui-destructive');
<<<<<<< HEAD
  return (
    <div role="listitem" className="mnwui-row-item">
      {press
        ? (
          <button
            type="button"
            className={cx(className, 'mnwui-pressable')}
            disabled={disabled}
            onPointerDown={to === undefined ? undefined : () => prefetch(to)}
            onClick={press}
          >
            {content}
          </button>
        )
        : <div className={className}>{content}</div>}
    </div>
  );
=======
  const row = press
    ? <button type="button" className={cx(className, 'mnwui-pressable')} disabled={disabled} onClick={press}>{content}</button>
    : <div className={className}>{content}</div>;
  if (movable) return <div role="listitem" className="mnwui-row-item mnwui-movable">{row}<ReorderHandle title={children} /></div>;
  if (actions?.length) return <SwipeRow actions={actions}>{row}</SwipeRow>;
  return <div role="listitem" className="mnwui-row-item">{row}</div>;
>>>>>>> origin/main
}

export const List = Object.assign(ListRoot, { Section, Row });
