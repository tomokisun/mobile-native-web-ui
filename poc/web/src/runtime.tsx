import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { registerBench } from './bench';
import { emit, handle } from './bridge';
import { matchRoute } from './router';
import { now } from './navigation';
import { ListScreen } from './screens/ListScreen';
import { DetailScreen, loadDetail } from './screens/DetailScreen';
import { screenState, type ScreenState } from './screenState';


type RenderParams = { url: string; state?: ScreenState };
type RenderResult = { url: string; receivedAt: number; committedAt: number; readyAt: number; frameVia: 'raf' | 'timeout' };

const root = createRoot(document.getElementById('root')!);
let rendered = false;

/**
 * Resolves once the committed frame has been painted: a task queued from inside rAF runs
 * right after that frame's layout and paint, one frame sooner than a second rAF.
 * Off-screen WKWebViews may throttle rAF, so a timeout races it and the winner is reported.
 */
function nextPresentedFrame(): Promise<'raf' | 'timeout'> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve('timeout'), 50);
    const painted = new MessageChannel();
    painted.port1.onmessage = () => { clearTimeout(t); painted.port1.close(); resolve('raf'); };
    requestAnimationFrame(() => painted.port2.postMessage(null));
  });
}

async function render({ url, state }: RenderParams): Promise<RenderResult> {
  if (rendered) throw new Error('this WebView already rendered a screen');
  rendered = true;
  const receivedAt = now();
  Object.assign(screenState, state ?? {});

  const route = matchRoute(url);
  let element: React.ReactNode;
  switch (route.name) {
    case 'list': element = <ListScreen n={route.n} />; break;
    case 'detail': element = <DetailScreen data={await loadDetail(route.id, route.delay)} />; break;
    default: element = <p>Not found: {route.path}</p>;
  }

  flushSync(() => root.render(element));
  const committedAt = now();
  if (state) window.scrollTo(0, state.scrollY);
  const frameVia = await nextPresentedFrame();
  const result = { url, receivedAt, committedAt, readyAt: now(), frameVia };
  emit('screen.ready', result);
  return result;
}

export function startRuntime() {
  handle('screen', 'render', render);
  handle('screen', 'captureState', (): ScreenState => ({ ...screenState, scrollY: window.scrollY }));
  registerBench();
  emit('runtime.ready', { at: now(), timeOrigin: performance.timeOrigin });
}
