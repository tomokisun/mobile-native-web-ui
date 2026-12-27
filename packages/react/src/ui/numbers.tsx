import { useEffect, useRef, type CSSProperties } from 'react';
import { isNative, native } from '@mnwui/bridge';
import { useLatest } from '../hooks.ts';
import { cx } from './cx.ts';
import * as strings from './strings.ts';
import './numbers.css';
import './unseen.css';

interface Range {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  label: string;
  disabled?: boolean;
}

export interface SliderProps extends Range {
  /** The finger has left the slider. */
  onCommit?: (value: number) => void;
  /** What screen readers say instead of the number, such as "50%". */
  valueText?: string;
  name?: string;
}

export function Slider({ value, onChange, onCommit, min = 0, max = 1, step = (max - min) / 100, label, valueText, name, disabled }: SliderProps) {
  const input = useRef<HTMLInputElement>(null);
  const commit = useLatest(onCommit);
  // React's onChange is the DOM's `input` event, and it has none for `change`.
  useEffect(() => {
    const element = input.current!;
    const listener = () => commit.current?.(element.valueAsNumber);
    element.addEventListener('change', listener);
    return () => element.removeEventListener('change', listener);
  }, [commit]);
  const filled = max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;
  return (
    <input
      ref={input}
      type="range"
      className="mnwui-slider"
      data-mnwui-pan-x=""
      aria-label={label}
      aria-valuetext={valueText}
      {...{ min, max, step, name, value, disabled }}
      style={{ '--filled': filled } as CSSProperties}
      onChange={(event) => onChange(event.target.valueAsNumber)}
    />
  );
}

export type StepperProps = Range;

const HOLD_DELAY = 500;
const REPEAT_INTERVAL = 120;

/** Two buttons that change a number shown elsewhere, such as in the `detail` of the row. */
export function Stepper({ value, onChange, min = 0, max = 100, step = 1, label, disabled }: StepperProps) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** The buttons were held, so the click at the end is not one more step. */
  const held = useRef(false);
  const stop = () => clearTimeout(timer.current);
  useEffect(() => stop, []);

  const by = (direction: 1 | -1) => {
    // Keeps 0.1 + 0.2 at 0.3.
    const next = Number(Math.min(max, Math.max(min, value + direction * step)).toFixed(10));
    if (next === value) return stop();
    if (isNative()) void native.haptics.selection();
    onChange(next);
  };
  const latest = useLatest(by);
  const hold = (direction: 1 | -1) => {
    held.current = false;
    const repeat = () => {
      held.current = true;
      timer.current = setTimeout(repeat, REPEAT_INTERVAL);
      latest.current(direction);
    };
    timer.current = setTimeout(repeat, HOLD_DELAY);
  };
  const button = (direction: 1 | -1, name: string, reached: boolean) => (
    <button
      type="button"
      className={cx('mnwui-step', direction > 0 && 'mnwui-step-up')}
      aria-label={name}
      disabled={disabled || reached}
      onPointerDown={() => hold(direction)}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onClick={() => { if (!held.current) by(direction); held.current = false; }}
    />
  );
  return (
    <span role="group" aria-label={label} className="mnwui-stepper">
      {button(-1, strings.decrease(), value <= min)}
      {button(1, strings.increase(), value >= max)}
      <output className="mnwui-unseen">{value}</output>
    </span>
  );
}
