import { useId, type InputHTMLAttributes, type Ref } from 'react';
import { cx } from './cx.ts';
import { ListItem } from './ListItem.tsx';
import { useTyped } from './useTyped.ts';
import { defaultKey } from '../typing.ts';
import './TextField.css';

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Says what is wrong with the value. */
  error?: string;
  /** Shown under the field while there is no error. */
  help?: string;
  /** Grows with its text. */
  multiline?: boolean;
  inputRef?: Ref<HTMLInputElement & HTMLTextAreaElement>;
}

/** A row of a `List` or on its own. Give it a `name` and the text survives hibernation. */
export function TextField({ label, value, onChange, error, help, multiline, inputRef, placeholder, className, onFocus, ...rest }: TextFieldProps) {
  const { value: shown, typed, ...composition } = useTyped(value, onChange, rest);
  const noteId = useId();
  const Control = (multiline ? 'textarea' : 'input') as 'input';
  const note = error || help;
  return (
    <ListItem className={cx('mnwui-field-item', className)}>
      <label className={cx('mnwui-row', 'mnwui-field', !!error && 'mnwui-field-invalid')}>
        <span className="mnwui-field-label" aria-hidden="true">{label}</span>
        {/* The copy of the text gives a multiline field its height. */}
        <span className="mnwui-field-value" data-value={multiline ? shown : undefined}>
          <Control
            {...rest}
            {...composition}
            {...(multiline && { rows: 1 })}
            ref={inputRef}
            aria-label={label}
            aria-invalid={error ? true : undefined}
            aria-describedby={note ? noteId : undefined}
            value={shown}
            // The Android label rests in an empty field, which CSS only sees through a placeholder.
            placeholder={placeholder ?? ' '}
            onChange={(event) => typed(event.target.value)}
            onFocus={(event) => {
              // The keyboard reads it after this event. Not every WebKit has the property.
              if (!multiline && !rest.enterKeyHint) event.target.setAttribute('enterkeyhint', defaultKey(event.target));
              onFocus?.(event);
            }}
          />
        </span>
      </label>
      <p id={noteId} aria-live="polite" className={cx('mnwui-field-note', !!error && 'mnwui-destructive')}>{note}</p>
    </ListItem>
  );
}
