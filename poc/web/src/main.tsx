import { isNative } from './bridge';
import { startRuntime } from './runtime';

startRuntime();

// In a plain browser there is no shell, so render the route in the address bar.
if (!isNative()) {
  const path = location.hash.slice(1) || '/list?n=50';
  window.__mnwui!.receive({ v: 1, kind: 'call', id: 'dev', module: 'screen', method: 'render', params: { url: path } });
}
