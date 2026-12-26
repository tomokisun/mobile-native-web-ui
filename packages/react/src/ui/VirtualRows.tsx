import { Fragment, useContext, useEffect, useLayoutEffect, useMemo, useReducer, useRef, type Key, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import type { Json } from '@mnwui/bridge';
import { ScreenContext } from '../context.ts';
import { useLatest } from '../hooks.ts';
import { ReorderContext } from './reorder.tsx';
import './VirtualRows.css';

export interface VirtualRowsProps<T> {
  items: readonly T[];
  /** Must stay with its item when the order changes. */
  keyOf: (item: T, index: number) => Key;
  /** Draws one row, which has to be a single element such as a `List.Row`. */
  children: (item: T, index: number) => ReactNode;
  /** Height of a row before the first ones are measured. */
  estimate?: number;
  /** Less than a screen is left below. Called once for each length of `items`. */
  onEndReached?: () => void;
  /** Tells two of them on one screen apart when the scroll position is restored. */
  name?: string;
}

interface Saved { index: number; top: number }

/** Screens of rows kept ready above and below. The first frame draws less, so the screen opens sooner. */
const MARGIN = 1;
const FIRST_MARGIN = 0.25;
/** This long without a scroll event, the page stands still. */
const IDLE = 200;

/**
 * Knows where each row is, from the measured heights and a guess for the rest. When a guess turns
 * out wrong, the row at the top of the window stays where it is and `drift` holds the difference.
 * Moving the scroll position instead would stop a flick on iOS, so that waits for a standstill.
 */
class Layout {
  keys: Key[] = [];
  drift = 0;
  /** The part of the rows in the window, in pixels from the first row. */
  view = { top: 0, height: innerHeight };
  range = { start: 0, end: 0 };
  margin = FIRST_MARGIN;
  /** Applied with the next commit, together with the heights that make up for it. */
  scrollBy = 0;
  private offsets = new Float64Array(1);
  private readonly heights = new Map<Key, number>();
  private sum = 0;

  constructor(private estimate: number, private readonly saved?: Saved) {}

  get total(): number { return this.offsets[this.keys.length] + this.drift; }
  topOf(index: number): number { return this.offsets[index] + this.drift; }

  place(keys: Key[]): void {
    this.measure(keys);
    this.fit();
  }

  /** Works out where the rows are, and leaves the choice of the drawn ones as it is. */
  measure(keys = this.keys): void {
    const anchor = this.view.top > 0 && this.keys.length > 0 ? this.at(this.view.top) : -1;
    const key = this.keys[anchor];
    const top = anchor < 0 ? 0 : this.topOf(anchor);
    this.keys = keys;
    this.offsets = new Float64Array(keys.length + 1);
    keys.forEach((k, i) => { this.offsets[i + 1] = this.offsets[i] + (this.heights.get(k) ?? this.guess(i)); });
    if (anchor < 0 || keys.length === 0) this.drift = 0;
    else {
      const found = keys[anchor] === key ? anchor : keys.indexOf(key);
      this.drift = top - this.offsets[found < 0 ? Math.min(anchor, keys.length - 1) : found];
    }
  }

  /** Chooses the rows to draw. */
  fit(): void {
    const { top, height } = this.view;
    const count = this.keys.length;
    this.range = count === 0 ? { start: 0, end: 0 } : {
      start: this.at(top - height * this.margin),
      end: this.at(top + height * (1 + this.margin)) + 1,
    };
  }

  /** Whether half of the margin is used up. */
  get isShort(): boolean {
    const { top, height } = this.view;
    const { start, end } = this.range;
    const spare = height * this.margin / 2;
    return (start > 0 && this.topOf(start) > top - spare) || (end < this.keys.length && this.topOf(end) < top + height + spare);
  }

  measured(index: number, height: number): boolean {
    const key = this.keys[index];
    const before = this.heights.get(key);
    if (before !== undefined && Math.abs(before - height) < 0.5) return false;
    this.heights.set(key, height);
    this.sum += height - (before ?? 0);
    this.estimate = this.sum / this.heights.size;
    return true;
  }

  /** Gives the drift back to the scroll position. */
  settle(): boolean {
    if (this.drift === 0) return false;
    this.scrollBy -= this.drift;
    this.view.top -= this.drift;
    this.drift = 0;
    return true;
  }

  /** The row at the top of the window and its place, which is all it takes to come back here. */
  save(): Saved {
    const index = this.keys.length ? this.at(this.view.top) : 0;
    return { index, top: this.topOf(index) };
  }

  private guess(index: number): number {
    return this.saved && index < this.saved.index ? this.saved.top / this.saved.index : this.estimate;
  }

  /** The row at a height, or the nearest one. */
  private at(y: number): number {
    let [low, high] = [0, this.keys.length - 1];
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (this.topOf(middle) <= y) low = middle; else high = middle - 1;
    }
    return low;
  }
}

/** The rows, without the elements the Android shell adds for a moment while a screen reader is on. */
function* rowsBetween(above: Element, below: Element): Generator<Element> {
  for (let row = above.nextElementSibling; row && row !== below; row = row.nextElementSibling) {
    if (!row.hasAttribute('data-mnwui-passing')) yield row;
  }
}

/** Rows of a `List` or `List.Section`, of which only those near the window are in the page. */
export function VirtualRows<T>({ items, keyOf, children, estimate = 56, onEndReached, name = 'rows' }: VirtualRowsProps<T>) {
  const screen = useContext(ScreenContext);
  const stateKey = `mnwui.${name}`;
  const [, draw] = useReducer((n: number) => n + 1, 0);
  const above = useRef<HTMLDivElement>(null);
  const below = useRef<HTMLDivElement>(null);
  const restored = useRef(false);
  const layout = useMemo(() => {
    const saved = screen?.state.values[stateKey] as Saved | undefined;
    const created = new Layout(estimate, saved);
    if (saved) created.view.top = saved.top;
    return created;
    // Only the first values count.
  }, []);

  const keys = useMemo(() => items.map(keyOf), [items]);
  if (layout.keys !== keys) layout.place(keys);
  const { start, end } = layout.range;

  // Rows change their height when a picture loads or the text size changes.
  const resizes = useMemo(() => {
    const known = new WeakMap<Element, number>();
    const observer = new ResizeObserver((entries) => {
      // The first report of each row says nothing new.
      if (entries.some(({ target }) => target.isConnected && Math.abs(target.getBoundingClientRect().height - known.get(target)!) >= 0.5)) draw();
    });
    return { known, observer, seen: new WeakSet<Element>() };
  }, []);

  /** Outside React, because new heights alone are no reason to draw the rows again. */
  const makeRoom = () => {
    const { range, keys, total } = layout;
    above.current!.style.height = `${keys.length ? layout.topOf(range.start) : 0}px`;
    below.current!.style.height = `${keys.length ? total - layout.topOf(range.end) : 0}px`;
  };
  const look = () => { layout.view = { top: -above.current!.getBoundingClientRect().top, height: innerHeight }; };
  const save = () => { if (screen) screen.state.values[stateKey] = layout.save() as unknown as Json; };

  useLayoutEffect(() => {
    makeRoom();
    if (!restored.current) {
      restored.current = true;
      // The runtime does this too, but only after the rows had to know where they are.
      if (screen?.state.scrollY) scrollTo(0, screen.state.scrollY);
    }
    if (layout.scrollBy) { scrollBy(0, layout.scrollBy); layout.scrollBy = 0; }
    look();
    let changed = false;
    let index = start;
    for (const row of rowsBetween(above.current!, below.current!)) {
      const { height } = row.getBoundingClientRect();
      resizes.known.set(row, height);
      if (layout.measured(index, height)) changed = true;
      row.setAttribute('aria-posinset', String(index + 1));
      row.setAttribute('aria-setsize', String(keys.length));
      index++;
    }
    if (index !== end) throw new Error('VirtualRows: each item has to draw exactly one element');
    if (changed) layout.measure();
    if (layout.isShort) { layout.fit(); changed = true; }
    // Rows above the first one or in front of it have no place to be.
    if (layout.drift && (layout.range.start === 0 || layout.topOf(layout.range.start) < 0)) changed = layout.settle();
    save();
    if (!changed) return;
    if (layout.scrollBy || layout.range.start !== start || layout.range.end !== end) draw();
    else makeRoom();
  });

  const ends = useLatest(onEndReached);
  const count = keys.length;
  useEffect(() => { if (count > 0 && end === count) ends.current?.(); }, [count, end === count, ends]);

  useEffect(() => {
    let idle: ReturnType<typeof setTimeout> | undefined;
    const scrolled = () => {
      look();
      save();
      if (layout.isShort) { layout.fit(); flushSync(draw); }
      clearTimeout(idle);
      idle = setTimeout(() => { if (layout.settle()) flushSync(draw); }, IDLE);
    };
    // The rest of the margin comes once the first frame is out.
    const frame = requestAnimationFrame(() => { idle = setTimeout(() => { layout.margin = MARGIN; scrolled(); }); });
    addEventListener('scroll', scrolled, { passive: true });
    addEventListener('resize', scrolled);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(idle);
      removeEventListener('scroll', scrolled);
      removeEventListener('resize', scrolled);
    };
  }, [layout]);

  useEffect(() => {
    for (const row of rowsBetween(above.current!, below.current!)) {
      if (resizes.seen.has(row)) continue;
      resizes.seen.add(row);
      resizes.observer.observe(row);
    }
  }, [resizes, start, end, keys]);
  useEffect(() => () => { resizes.observer.disconnect(); resizes.seen = new WeakSet(); }, [resizes]);

  return (
    // Rows out of the page can't make room for one that is dragged.
    <ReorderContext.Provider value={undefined}>
      <div ref={above} aria-hidden="true" className="mnwui-virtual" />
      {items.slice(start, end).map((item, i) => <Fragment key={keys[start + i]}>{children(item, start + i)}</Fragment>)}
      <div ref={below} aria-hidden="true" />
    </ReorderContext.Provider>
  );
}
