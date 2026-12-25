import { mark, startApp } from '@mnwui/react';
import { bundleVersion, screens } from 'virtual:mnwui/screens';

/** Null when the engine does not time requests to the app's own files. */
const ended = (type: string) => {
  const ends = performance.getEntriesByType(type).map((entry) => (entry as PerformanceResourceTiming).responseEnd);
  const last = Math.max(0, ...ends);
  return last > 0 ? performance.timeOrigin + last : null;
};
mark('bench.page', {
  opened: performance.timeOrigin,
  html: ended('navigation'),
  script: ended('resource'),
  evaluated: performance.timeOrigin + performance.now(),
});
void startApp({ screens, bundleVersion });
