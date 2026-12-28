import { useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import { native, isNative } from '@mnwui/bridge';
import { cx } from './cx.ts';
import { useTyped } from './useTyped.ts';

export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  name?: string;
  disabled?: boolean;
}

export function Switch({ checked, onChange, label, name, disabled }: SwitchProps) {
  return (
    <input
      type="checkbox"
      role="switch"
      className="mnwui-switch"
      aria-label={label}
      {...{ name, checked, disabled }}
      onChange={(event) => {
        if (isNative()) void native.haptics.selection();
        onChange(event.target.checked);
      }}
    />
  );
}

export interface SegmentedControlProps<T extends string> {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  label: string;
}

export function SegmentedControl<T extends string>({ value, options, onChange, label }: SegmentedControlProps<T>) {
  const name = useId();
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  return (
    <div role="radiogroup" aria-label={label} className="mnwui-segmented" style={{ '--count': options.length, '--index': index } as React.CSSProperties}>
      {options.map((option) => (
        <label key={option.value} className="mnwui-segment">
          <input
            type="radio"
            // One element for VoiceOver, as large as the segment.
            aria-label={option.label}
            {...{ name }}
            value={option.value}
            checked={option.value === value}
            onChange={() => {
              if (isNative()) void native.haptics.selection();
              onChange(option.value);
            }}
          />
          <span aria-hidden="true">{option.label}</span>
        </label>
      ))}
    </div>
  );
}

export interface SearchFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value' | 'type'> {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  onSubmit?: () => void;
}

export function SearchField({ value, onChange, placeholder, onSubmit, className, ...rest }: SearchFieldProps) {
  const { value: shown, typed, ...composition } = useTyped(value, onChange, rest);
  return (
    <form
      role="search"
      className={cx('mnwui-search', className)}
      onSubmit={(event) => {
        event.preventDefault();
        (document.activeElement as HTMLElement | null)?.blur();
        onSubmit?.();
      }}
    >
      <input
        {...rest}
        {...composition}
        type="search"
        enterKeyHint="search"
        autoCorrect="off"
        autoCapitalize="off"
        aria-label={placeholder}
        value={shown}
        placeholder={placeholder}
        onChange={(event) => typed(event.target.value)}
      />
    </form>
  );
}

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> {
  onPress?: () => void;
  variant?: 'filled' | 'tinted' | 'plain';
  destructive?: boolean;
}

export function Button({ variant = 'filled', destructive, onPress, className, ...rest }: ButtonProps) {
  return <button type="button" {...rest} onClick={onPress && (() => onPress())} className={cx('mnwui-button', `mnwui-button-${variant}`, destructive && 'mnwui-destructive', className)} />;
}

export interface EmptyStateProps {
  title: string;
  message?: string;
  icon?: ReactNode;
  action?: ReactNode;
}

export function EmptyState({ title, message, icon, action }: EmptyStateProps) {
  return (
    <div className="mnwui-empty">
      {icon && <div aria-hidden>{icon}</div>}
      <h2>{title}</h2>
      {message && <p>{message}</p>}
      {action}
    </div>
  );
}
