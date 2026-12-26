import { mark, useScreenState } from '@mnwui/react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { Conversation, Shown } from './conversation.ts';

// PROBE
const probe = (why: string) => mark('chat.layout', JSON.stringify({ why, y: Math.round(scrollY), page: page().scrollHeight, inner: innerHeight, client: page().clientHeight, vh: Math.round(visualViewport!.height), vtop: Math.round(visualViewport!.offsetTop) }));
// PROBE END
/** This close to the end still counts as reading the newest message. */
const NEAR_END = 60;
/** A finger that moves the page further up than this takes it away from the end. */
const AT_END = 8;
/** For this long after a scroll to the end, iOS may still report where the page was before, or be moving it itself. */
const LATE = 2000;
/** Older messages are asked for this far ahead, in screens. */
const AHEAD = 3;

const page = () => document.documentElement;
/** iOS counts the area of the home indicator in `innerHeight` while a page scrolls, and leaves the keyboard out of it at times. */
const visibleHeight = () => Math.min(window.innerHeight, page().clientHeight, window.visualViewport!.height);
const end = () => Math.max(0, page().scrollHeight - visibleHeight());
const distanceToEnd = () => end() - window.scrollY;
/** Never further than the end: while the keyboard opens, iOS goes past it when told to. */
const toEnd = () => window.scrollTo(0, end());

/**
 * A page grows downwards and starts at its top. A conversation starts at its end, stays there when
 * messages or the keyboard come, and must not move while older messages are put above.
 */
export function useScrollToNewest(conversation: Conversation, { messages, unsent }: Shown, list: RefObject<HTMLElement | null>) {
  const isTouched = useRef(false);
  const isMovedByFinger = useRef(false);
  const before = useRef({ oldest: 0, top: 0, sent: 0 });
  // The SDK brings back `scrollY`, which only means the same if the same messages are above.
  const [place, setPlace] = useScreenState<{ oldest: number; y: number } | null>('place', null);
  const restore = useRef(place);
  const [isAtEnd, setIsAtEnd] = useState(!place);
  const atEnd = useRef(!place);
  const followedAt = useRef(0);

  // Scrolling under a finger would take the page away from it.
  const follow = useCallback(() => {
    if (!atEnd.current || isTouched.current) return;
    followedAt.current = performance.now();
    toEnd();
  }, []);
  /** Puts right what iOS made of it, once the page is still: it adds its own scroll to a field that gets the keyboard. */
  const settle = useCallback(() => {
    if (atEnd.current && !isTouched.current && Math.abs(distanceToEnd()) > 1) toEnd();
  }, []);
  const setAtEnd = useCallback((next: boolean) => { atEnd.current = next; setIsAtEnd(next); }, []);
  const look = useCallback(() => {
    const distance = distanceToEnd();
    const isLate = !isMovedByFinger.current && performance.now() - followedAt.current < LATE;
    if (distance < AT_END) {
      atEnd.current = true;
      if (!isTouched.current) isMovedByFinger.current = false;
    } else if (!isLate) {
      atEnd.current = false;
    }
    setIsAtEnd(atEnd.current || distance < NEAR_END);
  }, []);

  useLayoutEffect(() => {
    const first = list.current?.querySelector<HTMLElement>(`[data-key]`);
    const oldest = messages[0]?.seq ?? 0;
    if (before.current.oldest > oldest) {
      const previous = list.current!.children[before.current.oldest - oldest]?.querySelector<HTMLElement>('[data-key]');
      if (previous) window.scrollBy(0, previous.getBoundingClientRect().top + window.scrollY - before.current.top);
    } else if (unsent.length > before.current.sent) {
      setAtEnd(true);
      follow();
    } else if (atEnd.current) {
      follow();
    } else if (before.current.oldest) {
      setIsAtEnd(distanceToEnd() < NEAR_END);
    }
    before.current = { oldest, top: first ? first.getBoundingClientRect().top + window.scrollY : 0, sent: unsent.length };
  }, [messages, unsent, list, setAtEnd, follow]);

  useEffect(() => {
    const wanted = restore.current;
    if (!wanted) return;
    setAtEnd(false);
    void (wanted.oldest < conversation.oldest ? conversation.loadOlder(wanted.oldest) : Promise.resolve())
      .then(() => { window.scrollTo(0, wanted.y); restore.current = null; });
  }, [conversation, setAtEnd]);

  useEffect(() => {
    let stillness: ReturnType<typeof setTimeout>;
    const whenStill = (then: () => void) => {
      clearTimeout(stillness);
      stillness = setTimeout(then, 200);
    };
    const onScroll = () => {
      if (restore.current) return;
      look();
      if (window.scrollY < window.innerHeight * AHEAD) void conversation.loadOlder().catch(() => {});
      whenStill(() => {
        settle();
        setPlace(atEnd.current ? null : { oldest: conversation.oldest, y: window.scrollY });
      });
    };
    // The keyboard and the growing text field take room from the messages.
    const onResize = () => {
      const { height, offsetTop } = window.visualViewport!;
      const keyboard = window.innerHeight - height - offsetTop;
      const homeIndicator = height > page().clientHeight ? window.innerHeight - page().clientHeight : 0;
      page().style.setProperty('--below', `${Math.max(0, keyboard, homeIndicator)}px`);
      probe('resize');
      follow();
      whenStill(() => { probe('still'); settle(); setTimeout(probe, 500, 'settled'); });
    };
    const sizes = new ResizeObserver(follow);
    sizes.observe(document.body);
    const onTouch = ({ touches }: TouchEvent) => { isTouched.current = touches.length > 0; };
    const onMove = () => { isMovedByFinger.current = true; };
    const moves = ['touchmove', 'wheel'] as const;
    for (const type of moves) addEventListener(type, onMove, { passive: true });
    const touches = ['touchstart', 'touchend', 'touchcancel'] as const;
    for (const type of touches) addEventListener(type, onTouch, { passive: true });
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', onResize);
    visualViewport!.addEventListener('resize', onResize);
    return () => {
      clearTimeout(stillness);
      sizes.disconnect();
      for (const type of touches) removeEventListener(type, onTouch);
      for (const type of moves) removeEventListener(type, onMove);
      removeEventListener('scroll', onScroll);
      removeEventListener('resize', onResize);
      visualViewport!.removeEventListener('resize', onResize);
    };
  }, [conversation, look, setPlace, follow, settle]);

  const scrollToEnd = useCallback(() => window.scrollTo({ top: end(), behavior: 'smooth' }), []);
  return { isAtEnd, scrollToEnd };
}
