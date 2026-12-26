import { createContext, useContext, useEffect, useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { isNative, native } from '@mnwui/bridge';
import { useLatest } from '../hooks.ts';
import { useNative } from '../native.ts';
import { strings } from './strings.ts';
import './reorder.css';
import './unseen.css';

export interface Reorder {
  move(from: number, to: number): void;
  /** Tells screen readers where a row went. */
  announce(text: string): void;
}

/** Set inside a section whose rows can be moved. */
export const ReorderContext = createContext<Reorder | undefined>(undefined);

const SLOP = 4;
const SETTLE = 200;
/** Closer than this to the top or bottom of the window, the page scrolls along. */
const EDGE = 100;
const SCROLL_SPEED = 14;

const rowsOf = (item: Element) => [...item.parentElement!.children].filter((row): row is HTMLElement => row.classList.contains('mnwui-row-item'));
const pageY = (clientY: number) => clientY + scrollY;

/** One row under the finger. The rows only change places in the page once it is let go. */
class Drag {
  to: number;
  private readonly from: number;
  private readonly rows: HTMLElement[];
  private readonly boxes: { top: number; height: number }[];
  private frame = 0;

  constructor(private readonly item: HTMLElement, private readonly startY: number, private clientY: number) {
    // Rows out of view get their real heights before they are measured.
    item.parentElement!.dataset.moving = '';
    this.rows = rowsOf(item);
    this.from = this.to = this.rows.indexOf(item);
    this.boxes = this.rows.map((row) => { const { top, height } = row.getBoundingClientRect(); return { top: pageY(top), height }; });
    for (const row of this.rows) if (row !== item) row.style.transition = `transform ${SETTLE}ms`;
    item.classList.add('mnwui-lifted');
    this.scroll();
  }

  follow(clientY: number): void {
    this.clientY = clientY;
    const { from, boxes } = this;
    const own = boxes[from];
    const last = boxes.at(-1)!;
    const by = Math.min(last.top + last.height - own.top - own.height, Math.max(boxes[0].top - own.top, pageY(clientY) - this.startY));
    this.item.style.transform = `translateY(${by}px)`;
    // Its front edge counts, because the middle of a tall row never gets past a low one at the end.
    const passed = (i: number) => {
      const middle = boxes[i].top + boxes[i].height / 2;
      return i < from ? own.top + by < middle : own.top + own.height + by > middle;
    };
    let to = from;
    while (to > 0 && passed(to - 1)) to--;
    if (to === from) while (to < boxes.length - 1 && passed(to + 1)) to++;
    if (to === this.to) return;
    this.to = to;
    if (isNative()) void native.haptics.selection();
    this.rows.forEach((row, i) => {
      if (i === from) return;
      const shift = i < from && i >= to ? own.height : i > from && i <= to ? -own.height : 0;
      row.style.transform = shift ? `translateY(${shift}px)` : '';
    });
  }

  /** Lets the row slide to its place, then calls back. */
  drop(done: () => void): void {
    cancelAnimationFrame(this.frame);
    const { from, to, boxes } = this;
    const by = to > from
      ? boxes[to].top + boxes[to].height - boxes[from].top - boxes[from].height
      : boxes[to].top - boxes[from].top;
    this.item.style.transition = `transform ${SETTLE}ms`;
    this.item.style.transform = `translateY(${by}px)`;
    setTimeout(done, SETTLE);
  }

  /** Puts the rows where the page has them. Nothing may animate while `reorder` changes that. */
  finish(reorder?: () => void): void {
    cancelAnimationFrame(this.frame);
    for (const row of this.rows) { row.style.transition = 'none'; row.style.transform = ''; }
    reorder?.();
    this.item.classList.remove('mnwui-lifted');
    void this.item.offsetHeight;
    for (const row of this.rows) row.style.transition = '';
    if (this.item.parentElement) delete this.item.parentElement.dataset.moving;
  }

  private scroll(): void {
    this.frame = requestAnimationFrame(() => {
      const past = this.clientY < EDGE ? this.clientY - EDGE : Math.max(0, this.clientY - innerHeight + EDGE);
      if (past) {
        const before = scrollY;
        scrollBy(0, Math.max(-1, Math.min(1, past / EDGE)) * SCROLL_SPEED);
        if (scrollY !== before) this.follow(this.clientY);
      }
      this.scroll();
    });
  }
}

/** Drags the row. A tap offers the same moves as a menu, for those who can't drag. */
export function ReorderHandle({ title }: { title: ReactNode }) {
  const { move, announce } = useContext(ReorderContext)!;
  const { menu } = useNative();
  const button = useRef<HTMLButtonElement>(null);
  const start = useRef<{ clientY: number; pageY: number }>(undefined);
  const drag = useRef<Drag>(undefined);
  const dragged = useRef(false);
  const latest = useLatest(move);
  useEffect(() => () => { drag.current?.finish(); drag.current = undefined; }, []);

  const itemOf = () => button.current!.closest<HTMLElement>('.mnwui-row-item')!;
  const place = () => { const rows = rowsOf(itemOf()); return { from: rows.indexOf(itemOf()), last: rows.length - 1 }; };
  const moveTo = (to: number) => {
    const { from, last } = place();
    if (to === from || to < 0 || to > last) return;
    flushSync(() => latest.current(from, to));
    // React may have taken the row out of the page to move it.
    button.current?.focus({ preventScroll: true });
    announce(strings().moved(to + 1, last + 1));
  };
  const down = ({ isPrimary, button: pressed, clientY, pointerId }: PointerEvent) => {
    dragged.current = false;
    if (!isPrimary || pressed !== 0 || drag.current) return;
    start.current = { clientY, pageY: pageY(clientY) };
    button.current!.setPointerCapture(pointerId);
  };
  const follow = ({ clientY }: PointerEvent) => {
    if (!start.current) return;
    if (!drag.current) {
      if (Math.abs(clientY - start.current.clientY) < SLOP) return;
      dragged.current = true;
      drag.current = new Drag(itemOf(), start.current.pageY, clientY);
      if (isNative()) void native.haptics.impact({ style: 'light' });
    }
    drag.current.follow(clientY);
  };
  const up = (cancelled: boolean) => {
    start.current = undefined;
    const current = drag.current;
    if (!current) return;
    if (cancelled) current.to = place().from;
    current.drop(() => {
      if (drag.current !== current) return;
      drag.current = undefined;
      const { from, last } = place();
      if (current.to === from) return current.finish();
      current.finish(() => flushSync(() => latest.current(from, current.to)));
      announce(strings().moved(current.to + 1, last + 1));
    });
  };
  const choose = async () => {
    if (dragged.current) return;
    const { from, last } = place();
    const words = strings();
    const targets: Record<string, number> = { top: 0, up: from - 1, down: from + 1, bottom: last };
    const id = await menu({
      anchor: button.current,
      items: (['top', 'up', 'down', 'bottom'] as const).map((name) => ({ id: name, title: words[name], disabled: name === 'top' || name === 'up' ? from === 0 : from === last })),
    });
    if (id && button.current) moveTo(targets[id]);
  };
  const key = (event: KeyboardEvent) => {
    const by = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (!by) return;
    event.preventDefault();
    moveTo(place().from + by);
  };
  return (
    <button
      ref={button}
      type="button"
      className="mnwui-handle"
      aria-label={typeof title === 'string' ? `${strings().move}: ${title}` : strings().move}
      onPointerDown={down}
      onPointerMove={follow}
      onPointerUp={() => up(false)}
      onPointerCancel={() => up(true)}
      onClick={() => void choose()}
      onKeyDown={key}
    />
  );
}
