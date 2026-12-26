import { useRef, type PointerEvent } from 'react';

const DELAY = 450;
const SLOP = 10;

/** Calls back with the pressed element that matches `selector`. Scrolling ends the press. */
export function useLongPress(selector: string, onLongPress: (element: HTMLElement) => void) {
  const press = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number }>(undefined);
  const end = () => { clearTimeout(press.current?.timer); press.current = undefined; };
  return {
    onPointerDown: (event: PointerEvent) => {
      const element = (event.target as Element).closest<HTMLElement>(selector);
      if (!element) return;
      press.current = { timer: setTimeout(() => onLongPress(element), DELAY), x: event.clientX, y: event.clientY };
    },
    onPointerMove: ({ clientX, clientY }: PointerEvent) => {
      if (press.current && Math.hypot(clientX - press.current.x, clientY - press.current.y) > SLOP) end();
    },
    onPointerUp: end,
    onPointerCancel: end,
  };
}
