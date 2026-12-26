import { on } from '@mnwui/bridge';

/**
 * Back on a screen, screen readers and keyboards go on from the control that opened the next one.
 * WebKit does not focus a button that is pressed, so it would be lost there.
 */
export function startFocusReturn(): void {
  let pressed: HTMLElement | undefined;
  addEventListener('click', ({ target }) => {
    pressed = (target as Element | null)?.closest?.<HTMLElement>('button, a[href], [role=button], [role=link]') ?? undefined;
  }, { capture: true, passive: true });
  on('screen.focus', () => {
    const { activeElement } = document;
    if (pressed?.isConnected && (!activeElement || activeElement === document.body)) pressed.focus({ preventScroll: true });
  });
}
