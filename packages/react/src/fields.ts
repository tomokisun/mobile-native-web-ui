import type { Json } from '@mnwui/bridge';

type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
const SKIPPED = new Set(['file', 'hidden', 'submit', 'button', 'reset', 'image']);

/** Fields that showed dots once. "Show password" turns them into plain text. */
const secrets = new WeakSet<Element>();
const isSecret = (el: Control) => {
  if (el.type === 'password') secrets.add(el);
  return secrets.has(el) || /\b(current-password|new-password|one-time-code|cc-(number|csc|exp|exp-month|exp-year))\b/.test(el.autocomplete);
};

/** For fields that are switched to plain text before anything is typed. */
export const rememberSecrets = (): void => document.querySelectorAll('input[type=password]').forEach((el) => secrets.add(el));

const controls = () => [...document.querySelectorAll<Control>('input, textarea, select')]
  .filter((el) => (el.name || el.id) && !isSecret(el) && !SKIPPED.has(el.type));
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
