import { call, handle } from './bridge';

/** Bridge round trips for bench/. Native drives these; screens never call them. */
export function registerBench() {
  handle('bench', 'echo', (params) => params);
  handle('bench', 'callNative', async ({ n, payload }: { n: number; payload: unknown }) => {
    const started = performance.now();
    for (let i = 0; i < n; i++) await call('bench', 'echo', { payload });
    return { ms: (performance.now() - started) / n };
  });
}
