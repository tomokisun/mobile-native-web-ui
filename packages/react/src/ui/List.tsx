import type { HTMLAttributes, MouseEvent, ReactNode } from 'react';
import { useNavigation } from '../hooks.ts';
import { cx } from './cx.ts';

export interface ListProps extends HTMLAttributes<HTMLDivElement> {
  /** Rows reach the screen edges instead of sitting in rounded groups. */
  plain?: boolean;
}

function ListRoot({ plain, className, children, ...rest }: ListProps) {
  return <div role="list" {...rest} className={cx('mnwui-list', plain && 'mnwui-list-plain', className)}>{children}</div>;
}

export interface SectionProps {
  header?: ReactNode;
  footer?: ReactNode;
  children?: ReactNode;
}

function Section({ header, footer, children }: SectionProps) {
  return (
    <section className="mnwui-section">
      {header && <h2 className="mnwui-section-header">{header}</h2>}
      <div className="mnwui-group">{children}</div>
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
}

function Row({ children, subtitle, detail, leading, accessory, to, onPress, destructive, disabled }: RowProps) {
  const nav = useNavigation();
  const open = (event: MouseEvent<HTMLButtonElement>) => {
    const { dataset } = event.currentTarget;
    dataset.opened = '';
    const closed = () => { delete dataset.opened; };
    nav.push(to!).then(closed, (error) => { closed(); throw error; });
  };
  const press = onPress ? () => onPress() : to === undefined ? undefined : open;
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
  return (
    <div role="listitem" className="mnwui-row-item">
      {press
        ? <button type="button" className={cx(className, 'mnwui-pressable')} disabled={disabled} onClick={press}>{content}</button>
        : <div className={className}>{content}</div>}
    </div>
  );
}

export const List = Object.assign(ListRoot, { Section, Row });
