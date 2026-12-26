import { useState, type HTMLAttributes, type ReactNode } from 'react';
import { useNavigation } from '../hooks.ts';
import { cx } from './cx.ts';
import * as strings from './strings.ts';
import './display.css';

export interface CardProps extends Omit<HTMLAttributes<HTMLElement>, 'onClick'> {
  /** Opens a route. */
  to?: string;
  onPress?: () => void;
}

/** With `to` or `onPress` the whole card is one button, so it can't hold others. */
export function Card({ to, onPress, className, ...rest }: CardProps) {
  const nav = useNavigation();
  const press = onPress ?? (to === undefined ? undefined : () => void nav.push(to));
  return press
    ? <button type="button" {...rest} className={cx('mnwui-card', 'mnwui-pressable', className)} onClick={press} />
    : <div {...rest} className={cx('mnwui-card', className)} />;
}

export interface TagProps {
  tone?: 'neutral' | 'tint' | 'success' | 'warning' | 'destructive';
  children: ReactNode;
}

/** A short state or category that can't be pressed. */
export function Tag({ tone = 'neutral', children }: TagProps) {
  return <span className={cx('mnwui-tag', `mnwui-tag-${tone}`)}>{children}</span>;
}

export interface ChipProps {
  children: ReactNode;
  /** Set for a filter that is on or off. */
  selected?: boolean;
  onPress?: () => void;
  /** Adds a button that takes the chip away. */
  onRemove?: () => void;
  disabled?: boolean;
}

export function Chip({ children, selected, onPress, onRemove, disabled }: ChipProps) {
  return (
    <span className={cx('mnwui-chip', selected && 'mnwui-chip-selected', disabled && 'mnwui-chip-disabled')}>
      {onPress
        ? <button type="button" className="mnwui-chip-body" aria-pressed={selected} disabled={disabled} onClick={onPress}>{children}</button>
        : <span className="mnwui-chip-body">{children}</span>}
      {onRemove && (
        <button
          type="button"
          className="mnwui-chip-remove"
          aria-label={typeof children === 'string' ? `${strings.remove()}: ${children}` : strings.remove()}
          disabled={disabled}
          onClick={onRemove}
        />
      )}
    </span>
  );
}

export interface ChipGroupProps {
  label: string;
  children: ReactNode;
}

/** Chips that wrap onto more lines. */
export function ChipGroup({ label, children }: ChipGroupProps) {
  return <div role="group" aria-label={label} className="mnwui-chips">{children}</div>;
}

export interface BadgeProps {
  /** Nothing is drawn at 0. Left out, the badge is a dot. */
  count?: number;
  /** What screen readers say, such as "3 unread". */
  label: string;
}

export function Badge({ count, label }: BadgeProps) {
  if (count !== undefined && count <= 0) return null;
  return (
    <span role="img" aria-label={label} className={cx('mnwui-badge', count === undefined && 'mnwui-badge-dot')}>
      {count !== undefined && (count > 99 ? '99+' : count)}
    </span>
  );
}

export interface AvatarProps {
  name: string;
  src?: string;
  size?: number;
}

/** Shows the initials until there is a picture. Screen readers skip it, so write the name next to it. */
export function Avatar({ name, src, size = 40 }: AvatarProps) {
  const [broken, setBroken] = useState<string>();
  return (
    <span aria-hidden="true" className="mnwui-avatar" style={{ width: size, height: size, fontSize: size * 0.4 }}>
      {src && src !== broken ? <img src={src} alt="" onError={() => setBroken(src)} /> : initials(name)}
    </span>
  );
}

/** "Hanako Sato" is HS. Names in Japanese, Chinese or Korean go by their first character. */
function initials(name: string): string {
  const words = name.trim().split(/\s+/);
  const picked = /^\p{Script=Latin}/u.test(name.trim()) && words.length > 1 ? [words[0], words.at(-1)!] : [words[0]];
  return picked.map((word) => [...word][0] ?? '').join('').toUpperCase();
}
