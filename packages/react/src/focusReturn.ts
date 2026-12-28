import { on } from '@mnwui/bridge';

/**
 * Back on a screen, screen readers and keyboards go on from the control that opened the next one.
 * WebKit does not focus a button that is pressed, so it would be lost there.
 */
export function startFocusReturn(signal: AbortSignal): void {
  let pressed: HTMLElement | undefined;
  let byFinger = false;
  addEventListener('click', ({ target, detail }) => {
    pressed = (target as Element | null)?.closest?.<HTMLElement>('button, a[href], [role=button], [role=link]') ?? undefined;
    // Keys and screen readers click without a count.
    byFinger = detail > 0;
  }, { capture: true, passive: true, signal });
  on('screen.focus', () => {
    const { activeElement } = document;
    if (!pressed?.isConnected || (activeElement && activeElement !== document.body)) return;
    if (byFinger) hideRing(pressed);
    pressed.focus({ preventScroll: true, focusVisible: !byFinger });
  });
}

/** Engines without `focusVisible` take a focus from code for one from the keyboard. access.css reads the mark. */
function hideRing(element: HTMLElement): void {
  element.dataset.mnwuiTapped = '';
  element.addEventListener('blur', () => { delete element.dataset.mnwuiTapped; }, { once: true });
}
