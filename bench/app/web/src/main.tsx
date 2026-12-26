import { mark, startApp } from '@mnwui/react';
import { bundleVersion, screens } from 'virtual:mnwui/screens';

/** Null when the engine does not time requests to the app's own files. */
const at = (times: number[], pick: (...times: number[]) => number) => {
  const known = times.filter((time) => time > 0);
  return known.length > 0 ? performance.timeOrigin + pick(...known) : null;
};
const requests = (type: string) => performance.getEntriesByType(type) as PerformanceResourceTiming[];
mark('bench.page', {
  opened: performance.timeOrigin,
  html: at(requests('navigation').map((request) => request.responseEnd), Math.max),
  parse: at(requests('resource').map((request) => request.startTime), Math.min),
  script: at(requests('resource').map((request) => request.responseEnd), Math.max),
  evaluated: performance.timeOrigin + performance.now(),
});
void startApp({ screens, bundleVersion });
