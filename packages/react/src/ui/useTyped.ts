import { useState, type CompositionEventHandler } from 'react';

interface Draft {
  text: string;
  /** What the app made of the text. Another value later is a change of its own. */
  answer?: string;
}

export interface Typed {
  value: string;
  /** Call it with the text of every change. */
  typed: (text: string) => void;
  onCompositionStart: CompositionEventHandler<HTMLInputElement>;
  onCompositionEnd: CompositionEventHandler<HTMLInputElement>;
}

/**
 * Writing to a field while an input method composes ends the composition, and its text then comes in
 * twice. An app that changes what is typed, for example to half-width, would do so with every key of
 * a Japanese keyboard. So the field keeps the typed text until the user confirms it.
 */
export function useTyped(value: string, onChange: (value: string) => void, handlers: Partial<Pick<Typed, 'onCompositionStart' | 'onCompositionEnd'>>): Typed {
  const [isComposing, setComposing] = useState(false);
  const [draft, setDraft] = useState<Draft>();
  let shown = isComposing ? draft : undefined;
  if (shown && shown.answer === undefined) setDraft(shown = { ...shown, answer: value });
  // Such as a chat that sends the message and empties its field.
  else if (shown && shown.answer !== value) shown = undefined;
  return {
    value: shown?.text ?? value,
    typed(text) {
      if (isComposing) setDraft({ text });
      onChange(text);
    },
    onCompositionStart(event) {
      setDraft(undefined);
      setComposing(true);
      handlers.onCompositionStart?.(event);
    },
    onCompositionEnd(event) {
      setComposing(false);
      handlers.onCompositionEnd?.(event);
    },
  };
}
