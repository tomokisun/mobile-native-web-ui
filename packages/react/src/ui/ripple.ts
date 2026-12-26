/** As Compose: a finger that starts to scroll within this time shows nothing. */
const DELAY = 100;
const GROW = 225;
const FADE = 150;

/** Android's answer to a touch: a circle that grows from the finger. ui.css draws it. */
export function startRipples(signal?: AbortSignal): void {
  /** The latest press of each control. An earlier one must not end it. */
  const latest = new WeakMap<HTMLElement, object>();
  let release: ((shown: boolean) => void) | undefined;

  document.addEventListener('pointerdown', (event) => {
    release?.(false);
    const target = (event.target as Element).closest<HTMLElement>('.mnwui-pressable, .mnwui-button');
    if (!target || target.matches(':disabled')) return;
    const { left, top, width, height } = target.getBoundingClientRect();
    const x = event.clientX - left;
    const y = event.clientY - top;
    const press = {};
    latest.set(target, press);
    let shownAt = 0;
    const show = () => {
      shownAt = Date.now();
      target.style.setProperty('--mnwui-ripple-at', `${x}px ${y}px`);
      target.style.setProperty('--mnwui-ripple-size', `${Math.hypot(Math.max(x, width - x), Math.max(y, height - y))}px`);
      target.dataset.mnwuiRipple = 'in';
    };
    const delay = setTimeout(show, DELAY);
    delete target.dataset.mnwuiRipple;

    release = (tapped) => {
      release = undefined;
      clearTimeout(delay);
      if (!shownAt && !tapped) return;
      if (!shownAt) show();
      const fade = () => {
        if (latest.get(target) !== press) return;
        target.dataset.mnwuiRipple = 'out';
        setTimeout(() => { if (latest.get(target) === press) delete target.dataset.mnwuiRipple; }, FADE);
      };
      const left = GROW - (Date.now() - shownAt);
      if (left > 0) setTimeout(fade, left); else fade();
    };
  }, { passive: true, signal });
  document.addEventListener('pointerup', () => release?.(true), { passive: true, signal });
  document.addEventListener('pointercancel', () => release?.(false), { passive: true, signal });
}
