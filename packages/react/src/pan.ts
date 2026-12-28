import { emit } from '@mnwui/bridge';

/** Whether something under the finger moves when it is dragged to the right. */
function movesRight(target: EventTarget | null): boolean {
  for (let el = target instanceof Element ? target : null; el && el !== document.body; el = el.parentElement) {
    if (el.matches('input[type=range], [data-mnwui-pan-x]')) return true;
    if (el.scrollLeft > 0 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true;
  }
  return false;
}

/** iOS 26 goes back from a swipe anywhere on the page, also from one that is meant for a slider. */
export function reportPans(signal: AbortSignal): void {
  let active = false;
  const report = (next: boolean) => {
    if (next !== active) emit('screen.pan', { active: active = next });
  };
  document.addEventListener('touchstart', (event) => report(movesRight(event.target)), { capture: true, passive: true, signal });
  for (const type of ['touchend', 'touchcancel'] as const) {
    document.addEventListener(type, (event) => { if (event.touches.length === 0) report(false); }, { capture: true, passive: true, signal });
  }
}
