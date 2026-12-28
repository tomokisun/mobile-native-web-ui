interface Place {
  element: Element;
  /** How much of the element is above the top of the view, 0 to 1. */
  passed: number;
  /** Width of the page this was read at. */
  width: number;
  /** Where the page was put, so that scrolling there is not taken for the user's. */
  scrollY?: number;
}

const SETTLE = 150;
/** WebKit reports a new size in steps while the window animates to it. */
const RESIZE_SETTLE = 300;
/** `innerWidth` can still be the old one when WebKit sends `resize`, and nothing tells when it changes. */
const pageWidth = () => document.documentElement.clientWidth;

/**
 * Text wraps differently at another width, so the same `scrollY` shows another part of the page.
 * This keeps what is at the top of the view there when the device turns or folds, or its window
 * changes size. Chromium does so itself.
 */
export function keepPlace(signal: AbortSignal): void {
  if (CSS.supports('overflow-anchor', 'auto')) return;
  let place: Place | undefined;
  let settle: ReturnType<typeof setTimeout> | undefined;
  let resized: ReturnType<typeof setTimeout> | undefined;

  const read = () => {
    // The page already has another width, and `followed` is still to run.
    if (resized || (place && place.width !== pageWidth())) return;
    if (place?.scrollY !== undefined && Math.abs(place.scrollY - scrollY) < 2) return;
    place = scrollY > 0 ? topmost() : undefined;
  };
  const scrolled = () => {
    clearTimeout(settle);
    settle = setTimeout(read, SETTLE);
  };
  const restore = () => {
    if (!place?.element.isConnected) {
      place = undefined;
      return scrolled();
    }
    const { top, height } = place.element.getBoundingClientRect();
    scrollTo(0, scrollY + top + place.passed * height);
    place.width = pageWidth();
    place.scrollY = scrollY;
  };

  const followed = () => {
    // The keyboard and new content change only the height.
    if (!place || (!resized && place.width === pageWidth())) return;
    clearTimeout(resized);
    resized = setTimeout(() => {
      resized = undefined;
      restore();
    }, RESIZE_SETTLE);
    restore();
  };

  read();
  addEventListener('scroll', scrolled, { passive: true, signal });
  addEventListener('resize', followed, { signal });
  const observer = new ResizeObserver(followed);
  observer.observe(document.documentElement);
  addEventListener('touchstart', () => {
    if (!resized) return;
    // The finger decides from here on.
    clearTimeout(resized);
    resized = undefined;
    place = undefined;
    scrolled();
  }, { passive: true, signal });
  signal.addEventListener('abort', () => {
    observer.disconnect();
    clearTimeout(settle);
    clearTimeout(resized);
  });
}

/** The smallest element near the top of the view. A gap between two rows only hits their container. */
function topmost(): Place | undefined {
  const hits = [1, 17, 33, 49]
    .map((y) => document.elementsFromPoint(innerWidth / 2, y).find(isScrolled))
    .filter((element) => element !== undefined);
  if (hits.length === 0) return undefined;
  const rects = hits.map((element) => element.getBoundingClientRect());
  const best = rects.reduce((least, { height }, i) => (height < rects[least].height ? i : least), 0);
  const { top, height } = rects[best];
  return { element: hits[best], passed: height > 0 ? -top / height : 0, width: pageWidth() };
}

/** A header that stays in view says nothing about the place on the page. */
function isScrolled(element: Element): boolean {
  for (let at: Element | null = element; at; at = at.parentElement) {
    if (/fixed|sticky/.test(getComputedStyle(at).position)) return false;
  }
  return true;
}
