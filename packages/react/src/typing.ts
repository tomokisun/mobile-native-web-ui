import { emit, on, shell } from '@mnwui/bridge';

type Field = HTMLInputElement | HTMLTextAreaElement;

const TEXT_FIELDS = 'input:not([type=button], [type=checkbox], [type=color], [type=file], [type=hidden], [type=image], [type=radio], [type=range], [type=reset], [type=submit]), textarea';
/** The browser scrolls a field out from behind the keyboard first. */
const REVEAL_DELAY = 100;
const REVEAL_GAP = 8;
/** WebKit scrolls to a field in an animation. */
const HOLD_TIME = 500;

export const isTextField = (target: unknown): target is Field => target instanceof Element && target.matches(TEXT_FIELDS);

/** The text field after this one, in the same form. Without a form, among those that have none either. */
export function nextField(field: Field): Field | undefined {
  const fields = [...document.querySelectorAll<Field>(TEXT_FIELDS)]
    .filter((el) => el === field || (el.form === field.form && !el.disabled && !el.readOnly && el.tabIndex >= 0 && el.getClientRects().length > 0));
  return fields[fields.indexOf(field) + 1];
}

/** What the return key does in a field whose screen does not say so. A form without a button to send it is not sent by the key. */
export const defaultKey = (field: Field) =>
  nextField(field) ? 'next' : field.form?.querySelector('button:not([type=button], [type=reset]), input[type=submit]') ? '' : 'done';

/** What a native text field does and one on a page does not. */
export function startTyping(): void {
  // At the end, so that a screen that handles the key itself comes first.
  addEventListener('keydown', onEnter);
  keepClearOfBars();
  movePageWithBar();
  askForKeyboard();
}

/** The keyboard has no bar with arrows, so its return key goes to the next field or closes it, as its label says. */
function onEnter(event: KeyboardEvent): void {
  // 229: WebKit ends the composition before it reports the key that confirmed it.
  if (event.key !== 'Enter' || event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
  const field = event.target;
  if (!(field instanceof HTMLInputElement) || !isTextField(field)) return;
  const hint = field.getAttribute('enterkeyhint');
  const next = hint === 'next' ? nextField(field) : undefined;
  if (next) {
    // Otherwise the form is sent.
    event.preventDefault();
    next.focus();
  } else if (hint === 'done') {
    field.blur();
  }
}

/** Browsers scroll a field into the view, also when a bar at the bottom of the page covers it there. */
function keepClearOfBars(): void {
  let timer: ReturnType<typeof setTimeout>;
  const reveal = () => {
    const field = document.activeElement;
    if (!isTextField(field)) return;
    const { left, width, top: fieldTop, bottom } = field.getBoundingClientRect();
    const hit = document.elementFromPoint(left + width / 2, bottom - 1);
    const bar = hit && !hit.contains(field) && !field.contains(hit) ? barOf(hit) : undefined;
    const barTop = bar && !bar.contains(field) ? bar.getBoundingClientRect().top : 0;
    // One that starts at the top of the page is a header or covers all of it, as a dialog does.
    if (barTop > 0) scrollBy(0, Math.min(fieldTop, bottom - barTop + REVEAL_GAP));
  };
  const later = () => {
    clearTimeout(timer);
    timer = setTimeout(reveal, REVEAL_DELAY);
  };
  addEventListener('focusin', later);
  window.visualViewport?.addEventListener('resize', later);
}

/**
 * A field in a bar, such as the one of a chat, is in sight wherever the page is. When the keyboard moves a
 * bar at the bottom, the page moves with it, so that the user still sees the same lines above it. On iOS
 * the shell does this, in the animation of the keyboard.
 */
function movePageWithBar(): void {
  const page = document.documentElement;
  const isIos = shell().platform === 'ios';
  let { clientHeight: height, clientWidth: width } = page;
  /** Where the page was before the browser scrolled to the field. */
  let start: number | undefined;
  let isTouched = false;
  /** The keyboard has moved the page. */
  let isMoved = false;
  let held: { top: number; until: number } | undefined;

  const isAtBottom = (bar: Element) => {
    const { top, bottom } = bar.getBoundingClientRect();
    return page.clientHeight - bottom < top / 2;
  };
  const keep = () => {
    if (!held || isTouched || performance.now() > held.until) return void (held = undefined);
    const top = Math.max(0, Math.min(held.top, page.scrollHeight - height));
    if (Math.abs(scrollY - top) > 1) scrollTo(0, top);
  };
  const hold = (top: number) => {
    held = { top, until: performance.now() + HOLD_TIME };
    keep();
  };
  const resized = () => {
    const change = height - page.clientHeight;
    const isTurned = width !== page.clientWidth;
    ({ clientHeight: height, clientWidth: width } = page);
    const from = start ?? (isIos ? undefined : scrollY);
    start = undefined;
    // A finger that drags the keyboard away moves the page itself.
    if (isTurned || isTouched) isMoved = false;
    if (isTurned || isTouched || change === 0) return;
    const field = document.activeElement;
    const bar = isTextField(field) ? barOf(field) : undefined;
    if (change > 0 && bar) {
      const moves = isAtBottom(bar);
      isMoved ||= moves;
      if (from !== undefined) hold(from + (moves ? change : 0));
      // In a dialog that scrolls.
      if (!moves) field!.scrollIntoView({ block: 'nearest' });
    } else if (change < 0 && isMoved) {
      isMoved = !!bar;
      held = undefined;
      // At its end the page has moved by itself.
      if (!isIos && scrollY < page.scrollHeight - height - 1) scrollBy(0, change);
    }
  };
  /** WebKit scrolls to a field also when it is in sight, except to this one. */
  let quiet: Field | undefined;
  /** Returns whether the field is in a bar. It is about to get the keyboard. */
  const begin = (field: Field) => {
    const bar = barOf(field);
    const isShort = page.scrollHeight <= page.clientHeight;
    if (isIos) emit('screen.typing', { movesPage: !!bar && !isShort && isAtBottom(bar) });
    // The shell does not know how far a page scrolls that did not before.
    start = bar && (field !== quiet || isShort) ? scrollY : undefined;
    return !!bar;
  };
  if (isIos) {
    const focusQuietly = (field: Field) => {
      if (!barOf(field)) return false;
      const isFocused = document.activeElement === field;
      if (!isFocused) quiet = field;
      begin(field);
      if (!isFocused) field.focus({ preventScroll: true });
      return true;
    };
    addEventListener('mousedown', ({ target }) => { if (isTextField(target)) focusQuietly(target); }, true);
    addEventListener('click', (event) => {
      const label = event.target instanceof Element && !isTextField(event.target) ? event.target.closest('label') : undefined;
      if (isTextField(label?.control) && focusQuietly(label.control)) event.preventDefault();
    }, true);
  }
  addEventListener('focusin', ({ target }) => {
    if (target === quiet) return;
    quiet = undefined;
    if (isTextField(target) && begin(target)) hold(scrollY);
  });
  addEventListener('focusout', ({ target }) => { if (target === quiet) quiet = undefined; });
  // A field stays focused when a finger drags the keyboard away, and a tap brings the keyboard back.
  addEventListener('click', ({ target }) => { if (!isIos && isTextField(target) && begin(target)) hold(scrollY); }, true);
  addEventListener('touchstart', () => { isTouched = true; start = undefined; }, { capture: true, passive: true });
  for (const type of ['touchend', 'touchcancel'] as const) {
    addEventListener(type, ({ touches }) => { isTouched = touches.length > 0; }, { capture: true, passive: true });
  }
  addEventListener('resize', resized);
  addEventListener('scroll', keep, { passive: true });
}

function barOf(element: Element): Element | undefined {
  for (let at: Element | null = element; at; at = at.parentElement) {
    if (/fixed|sticky/.test(getComputedStyle(at).position)) return at;
  }
  return undefined;
}

/**
 * A page only opens the keyboard for a field the user touched. The shell does it for one that the
 * code of a screen focused, such as the search field of a screen that has just opened.
 */
function askForKeyboard(): void {
  let isInView = false;
  let wasInView = false;
  let isTouched = false;
  const ask = () => { if (isInView && !isTouched && isTextField(document.activeElement)) emit('screen.keyboard', {}); };
  for (const type of ['touchend', 'mousedown', 'mouseup', 'click', 'keydown'] as const) {
    addEventListener(type, () => {
      isTouched = true;
      setTimeout(() => { isTouched = false; });
    }, { capture: true, passive: true });
  }
  addEventListener('focusin', ask);
  on('screen.focus', () => {
    isInView = true;
    // Back on a screen the keyboard stays closed, as in other apps.
    if (!wasInView) ask();
    wasInView = true;
  });
  on('screen.blur', () => { isInView = false; });
}
