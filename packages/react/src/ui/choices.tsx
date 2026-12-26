import { useEffect, useId, useRef, type ReactNode } from 'react';
import { cx } from './cx.ts';
import { ListItem } from './ListItem.tsx';
import './choices.css';

interface Toggle {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Some of what this box stands for is checked. */
  indeterminate?: boolean;
  name?: string;
  disabled?: boolean;
}

function Box({ onChange, indeterminate = false, ...rest }: Toggle & { 'aria-label'?: string; 'aria-labelledby'?: string; 'aria-describedby'?: string }) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current!.indeterminate = indeterminate; }, [indeterminate, rest.checked]);
  return (
    <>
      <input {...rest} ref={input} type="checkbox" onChange={(event) => onChange(event.target.checked)} />
      <span className="mnwui-check" aria-hidden="true" />
    </>
  );
}

export interface CheckboxProps extends Toggle {
  label: string;
}

/** The box alone. `CheckboxRow` comes with its text and is easier to hit. */
export function Checkbox({ label, ...toggle }: CheckboxProps) {
  return <span className="mnwui-choice mnwui-checkbox"><Box {...toggle} aria-label={label} /></span>;
}

export interface CheckboxRowProps extends Toggle {
  children: ReactNode;
  subtitle?: ReactNode;
}

/** A row of a `List` that is a checkbox as a whole. */
export function CheckboxRow({ children, subtitle, ...toggle }: CheckboxRowProps) {
  const id = useId();
  return (
    <ListItem>
      <label className={cx('mnwui-row', 'mnwui-choice', toggle.disabled ? 'mnwui-choice-disabled' : 'mnwui-pressable')}>
        <Box {...toggle} aria-labelledby={id} aria-describedby={subtitle ? `${id}s` : undefined} />
        <ChoiceText {...{ id, subtitle }}>{children}</ChoiceText>
      </label>
    </ListItem>
  );
}

export interface RadioGroupProps<T extends string> {
  value: T | undefined;
  options: { value: T; label: ReactNode; subtitle?: ReactNode; disabled?: boolean }[];
  onChange: (value: T) => void;
  label: string;
  name?: string;
}

/** Rows of a `List.Section`, of which one is chosen: a checkmark on iOS, radio buttons on Android. */
export function RadioGroup<T extends string>({ value, options, onChange, label, name }: RadioGroupProps<T>) {
  const id = useId();
  return (
    <ListItem>
      <div role="radiogroup" aria-label={label}>
        {options.map((option, i) => (
          <div key={option.value} className="mnwui-row-item">
            <label className={cx('mnwui-row', 'mnwui-choice', option.disabled ? 'mnwui-choice-disabled' : 'mnwui-pressable')}>
              <input
                type="radio"
                name={name ?? id}
                value={option.value}
                checked={option.value === value}
                disabled={option.disabled}
                aria-labelledby={`${id}${i}`}
                aria-describedby={option.subtitle ? `${id}${i}s` : undefined}
                onChange={() => onChange(option.value)}
              />
              <span className="mnwui-radio" aria-hidden="true" />
              <ChoiceText id={`${id}${i}`} subtitle={option.subtitle}>{option.label}</ChoiceText>
            </label>
          </div>
        ))}
      </div>
    </ListItem>
  );
}

/** Hidden from screen readers, which find the text as the name of the input that covers the row. */
function ChoiceText({ id, subtitle, children }: { id: string; subtitle?: ReactNode; children: ReactNode }) {
  return (
    <span className="mnwui-row-body" aria-hidden="true">
      <span id={id} className="mnwui-row-title">{children}</span>
      {subtitle && <span id={`${id}s`} className="mnwui-row-subtitle">{subtitle}</span>}
    </span>
  );
}
