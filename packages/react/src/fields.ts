import type { Json } from '@mnwui/bridge';

type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
const SKIPPED = new Set(['password', 'file', 'hidden', 'submit', 'button', 'reset', 'image']);

const controls = () => [...document.querySelectorAll<Control>('input, textarea, select')]
  .filter((el) => (el.name || el.id) && !SKIPPED.has(el.type));
const keyOf = (el: Control) => (el.type === 'radio' ? `${el.name}=${el.value}` : el.name || el.id);
const isToggle = (el: Control): el is HTMLInputElement => el.type === 'checkbox' || el.type === 'radio';

export function captureFields(): Record<string, Json> {
  return Object.fromEntries(controls().map((el) => [keyOf(el), isToggle(el) ? el.checked : el.value]));
}

/** Goes through the native setters and events, so controlled React inputs see the change too. */
export function restoreFields(fields: Record<string, Json>): void {
  for (const el of controls()) {
    const value = fields[keyOf(el)];
    if (isToggle(el)) {
      if (typeof value === 'boolean' && value !== el.checked) el.click();
    } else if (typeof value === 'string' && value !== el.value) {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, value);
      el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
    }
  }
}
