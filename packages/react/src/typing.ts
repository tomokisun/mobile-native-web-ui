import { emit, on, shell } from '@mnwui/bridge';

type Field = HTMLInputElement | HTMLTextAreaElement;

const TEXT_FIELDS = 'input:not([type=button], [type=checkbox], [type=color], [type=file], [type=hidden], [type=image], [type=radio], [type=range], [type=reset], [type=submit]), textarea';
/** The browser scrolls a field out from behind the keyboard first. */
const REVEAL_DELAY = 100;
const REVEAL_GAP = 8;
/** WebKit scrolls to a field in an animation. */
const HOLD_TIME = 500;
/** How long a page still moves after it got less room, on a slow device. */
const SETTLE_TIME = 2_000;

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
export function startTyping(signal: AbortSignal): void {
  // At the end, so that a screen that handles the key itself comes first.
  addEventListener('keydown', onEnter, { signal });
  keepComposing(signal);
  keepClearOfBars(signal);
  movePageWithBar(signal);
  askForKeyboard(signal);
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

/**
 * WebKit on iOS composes in the text node of a field. A new value takes that node out of the page, as when
 * a chat sends the message and empties its field, and nothing the user types after that arrives. With the
 * text deleted by the editor first, the next composition starts at the caret.
 */
function keepComposing(signal: AbortSignal): void {
  if (shell().platform !== 'ios') return;
  let composing: EventTarget | null = null;
  let timer: ReturnType<typeof setTimeout>;
  const compose = (field: EventTarget | null) => {
    clearTimeout(timer);
    composing = null;
    // A value set while WebKit still handles the key only ends the composition.
    timer = setTimeout(() => { composing = field; });
  };
  addEventListener('compositionupdate', ({ target }) => compose(target), { capture: true, signal });
  addEventListener('compositionend', () => compose(null), { capture: true, signal });
  for (const { prototype } of [HTMLInputElement, HTMLTextAreaElement]) {
    const original = Object.getOwnPropertyDescriptor(prototype, 'value')!;
    const { get, set } = original;
    signal.addEventListener('abort', () => Object.defineProperty(prototype, 'value', original));
    Object.defineProperty(prototype, 'value', {
      configurable: true,
      enumerable: true,
      get,
      set(this: Field, value: unknown) {
        if (this === composing && this === document.activeElement && value !== this.value) {
          composing = null;
          deleteText(this);
          // WebKit makes the keyboard drop its composition once the page empties a field that has text.
          set!.call(this, '0');
          set!.call(this, '');
        }
        set!.call(this, value);
      },
    });
  }
}

/** Without an event, because it is not the user who does it. */
function deleteText(field: Field): void {
  const hide = (event: Event) => event.stopImmediatePropagation();
  addEventListener('beforeinput', hide, true);
  addEventListener('input', hide, true);
  field.select();
  document.execCommand('delete');
  removeEventListener('beforeinput', hide, true);
  removeEventListener('input', hide, true);
}

/** Browsers scroll a field into the view, also when a bar at the bottom of the page covers it there. */
function keepClearOfBars(signal: AbortSignal): void {
  let timer: ReturnType<typeof setTimeout>;
  const later = () => {
    clearTimeout(timer);
    timer = setTimeout(uncover, REVEAL_DELAY);
  };
  addEventListener('focusin', later, { signal });
  window.visualViewport?.addEventListener('resize', later, { signal });
  signal.addEventListener('abort', () => clearTimeout(timer));
}

function uncover(): void {
  const field = document.activeElement;
  if (!isTextField(field)) return;
  const { left, width, top: fieldTop, bottom } = field.getBoundingClientRect();
  const hit = document.elementFromPoint(left + width / 2, bottom - 1);
  const bar = hit && !hit.contains(field) && !field.contains(hit) ? barOf(hit) : undefined;
  const barTop = bar && !bar.contains(field) ? bar.getBoundingClientRect().top : 0;
  // One that starts at the top of the page is a header or covers all of it, as a dialog does.
  if (barTop > 0) scrollBy(0, Math.min(fieldTop, bottom - barTop + REVEAL_GAP));
}

/**
 * A field in a bar, such as the one of a chat, is in sight wherever the page is. When the keyboard moves a
 * bar at the bottom, the page moves with it, so that the user still sees the same lines above it. On iOS
 * the shell does this, in the animation of the keyboard, and undoes the scroll of WebKit to the field.
 */
function movePageWithBar(signal: AbortSignal): void {
  const page = document.documentElement;
  const isIos = shell().platform === 'ios';
  let { clientHeight: height, clientWidth: width } = page;
  /** Where the page was before the browser scrolled to the field. */
  let start: number | undefined;
  let isTouched = false;
  /** The keyboard has moved the page. */
  let isMoved = false;
  let held: { top: number; until: number } | undefined;
  /** Until then a field without a bar stays in sight. */
  let showsUntil = 0;
  let timer: ReturnType<typeof setTimeout>;

  /**
   * WebKit scrolls to where the field was before the page had less room. That is the wrong place if `vh` made the
   * page above it shorter, and the browser then moves the page once more to keep its content where it was.
   */
  const show = () => {
    const field = document.activeElement;
    if (isTouched || performance.now() > showsUntil || !isTextField(field)) return;
    field.scrollIntoView({ block: 'nearest' });
    uncover();
  };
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
    showsUntil = change > 0 && !bar ? performance.now() + SETTLE_TIME : 0;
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
    } else if (change > 0) {
      clearTimeout(timer);
      timer = setTimeout(show, REVEAL_DELAY);
    }
  };
  /** The field is about to get the keyboard. */
  const begin = (target: EventTarget | null) => {
    const field = isTextField(target) ? target : target instanceof Element && target.closest('label')?.control;
    if (!isTextField(field)) return;
    const bar = barOf(field);
    const isShort = page.scrollHeight <= page.clientHeight;
    if (isIos) emit('screen.typing', { inBar: !!bar, movesPage: !!bar && !isShort && isAtBottom(bar) });
    // The shell cannot tell how far a page scrolls that did not before.
    start = bar && (!isIos || isShort) ? scrollY : undefined;
    if (start !== undefined) hold(start);
  };
  addEventListener('focusin', ({ target }) => begin(target), { signal });
  // Before the field gets the focus. One that has it may still have no keyboard, after a finger dragged that away.
  addEventListener('mousedown', ({ target }) => begin(target), { capture: true, signal });
  addEventListener('touchstart', () => { isTouched = true; start = undefined; showsUntil = 0; }, { capture: true, passive: true, signal });
  for (const type of ['touchend', 'touchcancel'] as const) {
    addEventListener(type, ({ touches }) => { isTouched = touches.length > 0; }, { capture: true, passive: true, signal });
  }
  addEventListener('resize', resized, { signal });
  signal.addEventListener('abort', () => clearTimeout(timer));
  addEventListener('scroll', () => {
    keep();
    // Chromium scrolls to the field step by step, and to the right place.
    if (isIos) show();
  }, { passive: true, signal });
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
function askForKeyboard(signal: AbortSignal): void {
  let isInView = false;
  let wasInView = false;
  let isTouched = false;
  const ask = () => { if (isInView && !isTouched && isTextField(document.activeElement)) emit('screen.keyboard', {}); };
  for (const type of ['touchend', 'mousedown', 'mouseup', 'click', 'keydown'] as const) {
    addEventListener(type, () => {
      isTouched = true;
      setTimeout(() => { isTouched = false; });
    }, { capture: true, passive: true, signal });
  }
  addEventListener('focusin', ask, { signal });
  on('screen.focus', () => {
    isInView = true;
    // Back on a screen the keyboard stays closed, as in other apps.
    if (!wasInView) ask();
    wasInView = true;
  });
  on('screen.blur', () => { isInView = false; });
}
