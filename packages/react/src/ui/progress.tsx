import type { CSSProperties } from 'react';
import { cx } from './cx.ts';
import './progress.css';

export interface ProgressBarProps {
  /** From 0 to 1. Left out, the bar only says that work goes on. */
  value?: number;
  label: string;
}

export function ProgressBar({ value, label }: ProgressBarProps) {
  const done = value === undefined ? undefined : Math.min(1, Math.max(0, value));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={done === undefined ? undefined : Math.round(done * 100)}
      className={cx('mnwui-progress', done === undefined && 'mnwui-progress-busy')}
      style={{ '--done': done } as CSSProperties}
    />
  );
}

export interface SpinnerProps {
  label: string;
  size?: 'small' | 'large';
}

export function Spinner({ label, size = 'small' }: SpinnerProps) {
  return (
    <span role="progressbar" aria-label={label} className={cx('mnwui-spinner', size === 'large' && 'mnwui-spinner-large')}>
      {/* One for iOS, one for Android. */}
      <svg className="mnwui-spinner-spokes" viewBox="0 0 20 20" aria-hidden="true">
        {Array.from({ length: 8 }, (_, i) => <path key={i} d="M10 1.5v4" opacity={(i + 1) / 8} transform={`rotate(${i * 45} 10 10)`} />)}
      </svg>
      <svg className="mnwui-spinner-arc" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9" pathLength="100" /></svg>
    </span>
  );
}

export interface SkeletonProps {
  /** CSS lengths. A number is in pixels. By default as wide as its parent and one line high. */
  width?: number | string;
  height?: number | string;
  circle?: boolean;
}

/** Stands where content will be. Screen readers skip it. */
export function Skeleton({ width, height, circle }: SkeletonProps) {
  return <span aria-hidden="true" className={cx('mnwui-skeleton', circle && 'mnwui-skeleton-circle')} style={{ width, height: height ?? (circle ? width : undefined) }} />;
}

export interface SkeletonRowsProps {
  count?: number;
  subtitle?: boolean;
  /** Leaves room for an icon or an avatar of this size. */
  leading?: number;
}

/** Rows of a `List` before their data is there, for the `skeleton` of a screen. */
export function SkeletonRows({ count = 8, subtitle, leading }: SkeletonRowsProps) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} aria-hidden="true" className="mnwui-row-item">
          <div className="mnwui-row">
            {leading && <span className="mnwui-row-leading"><Skeleton circle width={leading} /></span>}
            <span className="mnwui-row-body">
              {/* Uneven, like text. */}
              <span className="mnwui-row-title"><Skeleton width={`${[62, 45, 71, 53][i % 4]}%`} /></span>
              {subtitle && <span className="mnwui-row-subtitle"><Skeleton width={`${[84, 90, 66, 78][i % 4]}%`} /></span>}
            </span>
          </div>
        </div>
      ))}
    </>
  );
}
