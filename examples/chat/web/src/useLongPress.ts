import { useRef, type MouseEvent, type PointerEvent } from 'react';

const DELAY = 450;
const SLOP = 10;

/** Calls back with the pressed element that matches `selector`. Scrolling ends the press. */
export function useLongPress(selector: string, onLongPress: (element: HTMLElement) => void) {
  const press = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number }>(undefined);
  const wasLong = useRef(false);
  const end = () => { clearTimeout(press.current?.timer); press.current = undefined; };
  return {
    onPointerDown: (event: PointerEvent) => {
      const element = (event.target as Element).closest<HTMLElement>(selector);
      wasLong.current = false;
      if (!element) return;
      press.current = { timer: setTimeout(() => { wasLong.current = true; onLongPress(element); }, DELAY), x: event.clientX, y: event.clientY };
    },
    onPointerMove: ({ clientX, clientY }: PointerEvent) => {
      if (press.current && Math.hypot(clientX - press.current.x, clientY - press.current.y) > SLOP) end();
    },
    onPointerUp: end,
    onPointerCancel: end,
    /** The click that a long press ends with is not a tap. */
    onClickCapture: (event: MouseEvent) => {
      if (wasLong.current) event.stopPropagation();
      wasLong.current = false;
    },
  };
}
