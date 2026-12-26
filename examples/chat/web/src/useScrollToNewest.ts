import { mark, useScreenState } from '@mnwui/react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { Conversation, Shown } from './conversation.ts';

// PROBE
const probe = (why: string) => mark('chat.layout', JSON.stringify({
  why, y: Math.round(scrollY), page: document.documentElement.scrollHeight, inner: innerHeight, client: document.documentElement.clientHeight,
  vh: Math.round(visualViewport!.height), vtop: Math.round(visualViewport!.offsetTop), vpage: Math.round(visualViewport!.pageTop), secure: isSecureContext, locks: 'locks' in navigator,
  clipboard: 'clipboard' in navigator, online: navigator.onLine, entries: document.querySelectorAll('.entry').length,
  bottom: Math.round(document.querySelector('.bottom')?.getBoundingClientRect().bottom ?? -1), hidden: document.hidden,
}));
// PROBE END
/** This close to the end still counts as reading the newest message. */
const NEAR_END = 60;
/** Older messages are asked for this far ahead, in screens. */
const AHEAD = 3;

const page = () => document.documentElement;
const toEnd = () => window.scrollTo(0, page().scrollHeight);
const distanceToEnd = () => page().scrollHeight - window.innerHeight - window.scrollY;

/**
 * A page grows downwards and starts at its top. A conversation starts at its end, stays there when
 * messages or the keyboard come, and must not move while older messages are put above.
 */
export function useScrollToNewest(conversation: Conversation, { messages, unsent }: Shown, list: RefObject<HTMLElement | null>) {
  const [isAtEnd, setIsAtEnd] = useState(true);
  const atEnd = useRef(true);
  const isTouched = useRef(false);
  const before = useRef({ oldest: 0, top: 0, sent: 0 });
  // The SDK brings back `scrollY`, which only means the same if the same messages are above.
  const [place, setPlace] = useScreenState<{ oldest: number; y: number } | null>('place', null);
  const restore = useRef(place);

  // Scrolling under a finger would take the page away from it.
  const follow = useCallback(() => { if (atEnd.current && !isTouched.current) toEnd(); }, []);
  const setAtEnd = useCallback((next: boolean) => { atEnd.current = next; setIsAtEnd(next); }, []);

  useLayoutEffect(() => {
    const first = list.current?.querySelector<HTMLElement>(`[data-key]`);
    const oldest = messages[0]?.seq ?? 0;
    if (before.current.oldest > oldest) {
      const previous = list.current!.children[before.current.oldest - oldest]?.querySelector<HTMLElement>('[data-key]');
      if (previous) window.scrollBy(0, previous.getBoundingClientRect().top + window.scrollY - before.current.top);
    } else if (unsent.length > before.current.sent) {
      toEnd();
      setAtEnd(true);
    } else {
      follow();
    }
    before.current = { oldest, top: first ? first.getBoundingClientRect().top + window.scrollY : 0, sent: unsent.length };
  }, [messages, unsent, list, setAtEnd, follow]);

  useEffect(() => {
    const wanted = restore.current;
    if (!wanted) return;
    setAtEnd(false);
    void (wanted.oldest < conversation.oldest ? conversation.loadOlder(wanted.oldest) : Promise.resolve())
      .then(() => { probe('restoring'); window.scrollTo(0, wanted.y); restore.current = null; setTimeout(probe, 1500, 'restored'); });
  }, [conversation, setAtEnd]);

  useEffect(() => {
    let settle: ReturnType<typeof setTimeout>;
    const onScroll = () => {
      setAtEnd(distanceToEnd() < NEAR_END);
      if (restore.current) return;
      if (window.scrollY < window.innerHeight * AHEAD) void conversation.loadOlder().catch(() => {});
      clearTimeout(settle);
      settle = setTimeout(() => setPlace(atEnd.current ? null : { oldest: conversation.oldest, y: window.scrollY }), 200);
    };
    // The keyboard and the growing text field take room from the messages.
    const onResize = () => {
      const { height, offsetTop } = window.visualViewport!;
      page().style.setProperty('--keyboard', `${Math.max(0, window.innerHeight - height - offsetTop)}px`);
      follow();
      probe('resize'); setTimeout(probe, 700, 'resized');
    };
    const sizes = new ResizeObserver(follow);
    sizes.observe(document.body);
    probe('mount'); setTimeout(probe, 1500, 'later');
    const onTouch = ({ touches }: TouchEvent) => { isTouched.current = touches.length > 0; };
    const touches = ['touchstart', 'touchend', 'touchcancel'] as const;
    for (const type of touches) addEventListener(type, onTouch, { passive: true });
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', onResize);
    visualViewport!.addEventListener('resize', onResize);
    return () => {
      clearTimeout(settle);
      sizes.disconnect();
      for (const type of touches) removeEventListener(type, onTouch);
      removeEventListener('scroll', onScroll);
      removeEventListener('resize', onResize);
      visualViewport!.removeEventListener('resize', onResize);
    };
  }, [conversation, setAtEnd, setPlace, follow]);

  const scrollToEnd = useCallback(() => window.scrollTo({ top: page().scrollHeight, behavior: 'smooth' }), []);
  return { isAtEnd, scrollToEnd };
}
