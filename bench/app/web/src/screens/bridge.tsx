import { native } from '@mnwui/bridge';
import { defineScreen, mark } from '@mnwui/react';
import { useEffect } from 'react';

export default defineScreen({ route: '/bridge', preload: true, options: { title: 'ブリッジ' }, component: Bridge });

/** Times round trips for a tiny value and for the 1,000 rows the host app put in the store. */
function Bridge() {
  useEffect(() => {
    void (async () => {
      for (const [key, n] of [['small', 200], ['large', 20]] as const) {
        const started = performance.now();
        for (let i = 0; i < n; i++) await native.store.get({ key });
        mark(`bridge.${key}`, { ms: (performance.now() - started) / n });
      }
      mark('bridge.done');
    })();
  }, []);
  return null;
}
