import { useEffect, useRef, type CSSProperties, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { isNative, native } from '@mnwui/bridge';
import { useLatest } from '../hooks.ts';
import { cx } from './cx.ts';
import './swipe.css';

export interface RowAction {
  title: string;
  /** The row stays open until the returned promise settles. */
  onPress: () => void | Promise<unknown>;
  icon?: ReactNode;
  destructive?: boolean;
  /** Background under white text. By default grey, or red when destructive. */
  color?: string;
}

/** How far a finger moves before it is a swipe. */
const SLOP = 10;
/** A let-go row moves on as if it kept its speed for this long. */
const GLIDE = 120;
/** The part of the row's width that runs the first action by itself. */
const FULL = 0.6;
const SETTLE = 300;

/** The click of a touch comes at most this long after the finger is up. */
const CLICK_DELAY = 500;

/** The one open row. Any touch outside it closes it, and does nothing else. */
let opened: Swipe | undefined;

/**
 * Moves a row past its actions. It works on styles alone, so a swipe renders nothing. Positions count
 * from the start of the line to its end, so from right to left everything is the other way round.
 */
class Swipe {
  private x = 0;
  /** -1 when the page runs from right to left. */
  private side = 1;
  /** Width of the actions side by side. */
  private width = 0;
  private start?: { x: number; y: number; from: number };
  private last = { x: 0, at: 0, speed: 0 };
  private dragging = false;
  private full = false;
  private busy = false;

  constructor(readonly item: HTMLElement, private readonly body: HTMLElement, private readonly strip: HTMLElement, private readonly runFirst: () => void) {}

  down({ clientX, clientY, isPrimary, button, timeStamp }: PointerEvent): void {
    this.dragging = false;
    if (!isPrimary || button !== 0 || this.busy) return;
    this.turn();
    const x = clientX * this.side;
    this.start = { x, y: clientY, from: this.x };
    this.last = { x, at: timeStamp, speed: 0 };
  }

  move({ clientX, clientY, pointerId, timeStamp }: PointerEvent): void {
    if (!this.start) return;
    const x = clientX * this.side;
    const [dx, dy] = [x - this.start.x, clientY - this.start.y];
    if (!this.dragging) {
      if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return;
      // A closed row only goes to the start. The other way leads back to the last screen.
      if (Math.abs(dx) <= Math.abs(dy) || (this.start.from === 0 && dx > 0)) { this.start = undefined; return; }
      this.dragging = true;
      this.item.setPointerCapture(pointerId);
      this.measure();
      this.start.x = x;
      if (opened !== this) opened?.close();
    }
    const elapsed = timeStamp - this.last.at;
    if (elapsed > 0) this.last = { x, at: timeStamp, speed: (x - this.last.x) / elapsed };
    this.place(Math.min(0, this.start.from + x - this.start.x), false);
    const full = -this.x > this.fullAt;
    if (full !== this.full) {
      this.setFull(full);
      if (isNative()) void native.haptics.impact({ style: 'medium' });
    }
  }

  up(cancelled = false): void {
    if (!this.start) return;
    this.start = undefined;
    if (!this.dragging) return;
    this.dragging = false;
    setTimeout(swallowClick(), CLICK_DELAY);
    if (cancelled) return this.close();
    if (this.full) {
      this.place(-this.item.offsetWidth, true);
      this.runFirst();
    } else if (this.x + this.last.speed * GLIDE < -this.width / 2) this.open();
    else this.close();
  }

  /** A click on an open row, next to its actions, only closes it. */
  click(event: MouseEvent): void {
    if (this.x === 0 || this.strip.contains(event.target as Node)) return;
    event.preventDefault();
    event.stopPropagation();
    this.close();
  }

  open(): void {
    this.turn();
    this.measure();
    if (opened !== this) opened?.close();
    opened = this;
    this.setFull(false);
    this.place(-this.width, true);
    addEventListener('pointerdown', closeFromOutside, true);
    addEventListener('scroll', closeOpened, { passive: true });
  }

  close(): void {
    if (this.busy) return;
    if (opened === this) forgetOpened();
    this.setFull(false);
    this.place(0, true);
  }

  async run(action: RowAction): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    // The row stays where it is while the action asks something.
    if (opened === this) forgetOpened();
    closeGap(this.item);
    try {
      await action.onPress();
    } finally {
      this.busy = false;
      if (this.item.isConnected) this.close();
    }
  }

  private turn(): void { this.side = getComputedStyle(this.item).direction === 'rtl' ? -1 : 1; }

  private get fullAt(): number { return Math.max(this.width + 40, this.item.offsetWidth * FULL); }

  private measure(): void {
    if (this.x !== 0) return;
    this.strip.style.transition = 'none';
    this.strip.style.width = '';
    this.width = this.strip.offsetWidth;
  }

  private setFull(full: boolean): void {
    this.full = full;
    this.strip.classList.toggle('mnwui-actions-full', full);
  }

  private place(x: number, animated: boolean): void {
    this.x = x;
    const settle = `${SETTLE}ms cubic-bezier(.2, .8, .2, 1)`;
    this.body.style.transition = animated ? `transform ${settle}` : 'none';
    this.body.style.transform = x ? `translateX(${x * this.side}px)` : '';
    // Past their own width the actions stretch along, and shrink as fast as the row goes back.
    this.strip.style.transition = animated ? `width ${settle}` : 'none';
    if (this.width) this.strip.style.width = `${Math.max(-x, this.width)}px`;
    // Tells the shell that a drag towards the end closes the row and does not go back.
    this.body.toggleAttribute('data-mnwui-pan-x', x !== 0);
  }
}

function forgetOpened(): void {
  opened = undefined;
  removeEventListener('pointerdown', closeFromOutside, true);
  removeEventListener('scroll', closeOpened);
}

const closeOpened = () => opened?.close();

/**
 * Keeps the page from getting the click of the touch that is on the screen or has just left it. After a finger
 * that rested before it moved, WebKit clicks where it came down. When a swipe has removed that row by then,
 * the next one lies there and would open. A new touch has a click of its own.
 */
function swallowClick(): () => void {
  const stop = () => { removeEventListener('click', swallow, true); removeEventListener('pointerdown', stop, true); };
  const swallow = (click: Event) => {
    // One that an action makes with `element.click()`.
    if (!click.isTrusted) return;
    click.preventDefault();
    click.stopPropagation();
    stop();
  };
  addEventListener('click', swallow, true);
  addEventListener('pointerdown', stop, true);
  return stop;
}

function closeFromOutside(event: globalThis.PointerEvent): void {
  if (!opened || opened.item.contains(event.target as Node)) return;
  opened.close();
  const stop = swallowClick();
  const done = () => setTimeout(stop, CLICK_DELAY);
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, done, { capture: true, once: true });
}

/**
 * Chromium tells TalkBack at most twice a second where things are. It keeps what comes in between until the
 * page draws again, so without another frame the rows would stay where they slid from. Seen in WebView 133 and 145.
 */
const drawOnceMore = () => { setTimeout(() => requestAnimationFrame(() => {}), 600); };

/** When the action takes the row away, the rows below it slide up instead of jumping. */
function closeGap(item: HTMLElement): void {
  const parent = item.parentElement;
  if (!parent || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const top = (element: Element) => element.getBoundingClientRect().top + scrollY;
  const below: { row: Element; before: number }[] = [];
  const end = scrollY + innerHeight * 1.5;
  for (let row = item.nextElementSibling; row; row = row.nextElementSibling) {
    const before = top(row);
    if (before > end) break;
    below.push({ row, before });
  }
  const observer = new MutationObserver(() => {
    if (item.isConnected) return;
    observer.disconnect();
    const moved = below.map(({ row, before }) => ({ row, by: before - top(row) }));
    let slide: Animation | undefined;
    for (const { row, by } of moved) {
      if (row.isConnected && by) slide = row.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: 250, easing: 'ease-out' });
    }
    if (slide) slide.onfinish = drawOnceMore;
  });
  observer.observe(parent, { childList: true });
  // By then the user has said no, or the rows have moved for another reason.
  setTimeout(() => observer.disconnect(), 10_000);
}

export function SwipeRow({ actions, children }: { actions: RowAction[]; children: ReactNode }) {
  const item = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const swipe = useRef<Swipe>(undefined);
  const latest = useLatest(actions);
  useEffect(() => {
    const current = new Swipe(item.current!, body.current!, strip.current!, () => void current.run(latest.current[0]));
    swipe.current = current;
    return () => { if (opened === current) forgetOpened(); };
  }, [latest]);
  return (
    <div
      ref={item}
      role="listitem"
      className="mnwui-row-item mnwui-swipable"
      onPointerDown={(event) => swipe.current?.down(event)}
      onPointerMove={(event) => swipe.current?.move(event)}
      onPointerUp={() => swipe.current?.up()}
      onPointerCancel={() => swipe.current?.up(true)}
      onClickCapture={(event) => swipe.current?.click(event)}
    >
      <div ref={body} className="mnwui-swipe">
        {children}
        {/* Always there, so screen readers and keyboards reach the actions without a swipe. */}
        <div
          ref={strip}
          className="mnwui-actions"
          onFocus={(event) => { if (event.target.matches(':focus-visible')) swipe.current?.open(); }}
          onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) swipe.current?.close(); }}
        >
          {actions.map((action) => (
            <button
              key={action.title}
              type="button"
              className={cx('mnwui-action', action.destructive && 'mnwui-action-destructive')}
              style={action.color ? { '--action': action.color, color: '#fff' } as CSSProperties : undefined}
              onClick={() => void swipe.current?.run(action)}
            >
              {action.icon && <span aria-hidden="true">{action.icon}</span>}
              {action.title}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
