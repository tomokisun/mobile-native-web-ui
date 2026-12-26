import { edit, write } from './edit.mjs';

// React 18.2 is older than the SDK takes, and the adapters have none for React Router 5.
edit('mobile/web/package.json',
  [/"react": "[^"]*"/, '"react": "^18.3.1"'], [/"react-dom": "[^"]*"/, '"react-dom": "^18.3.1"'],
  [/\s*"@mnwui\/adapters": "[^"]*",/, '']);
edit('mobile/web/vite.config.ts', ['  envDir:', "  define: { 'process.env': { VITE_BACKEND_PORT: '3001' } },\n  envDir:"]);
edit('mobile/web/index.html', ['    <script type', '    <script>window.global = window;</script>\n    <script type']);
write('src/utils/historyUtils.ts', `import { createBrowserHistory, type History } from "history";

export let history: History = createBrowserHistory();
export const setHistory = (next: History) => {
  history = next;
};
`);
write('mobile/web/src/history.ts', `import { useNavigation, useRoute } from '@mnwui/react';
import { createLocation, createPath, type History, type Location } from 'history';
import { useState } from 'react';

/** React Router 5 takes a history object, so one that opens native screens is enough. */
export function useScreenHistory(): History {
  const { url } = useRoute();
  const nav = useNavigation();
  const [history] = useState(() => {
    const listeners = new Set<(location: Location, action: any) => void>();
    const go = (replace: boolean) => (to: any, state?: any) => {
      const next = createLocation(to, state, undefined, history.location);
      if (next.pathname !== history.location.pathname) return void (replace ? nav.replace(createPath(next)) : nav.push(createPath(next)));
      history.location = next;
      history.action = replace ? 'REPLACE' : 'PUSH';
      listeners.forEach((listener) => listener(next, history.action));
    };
    const history: any = {
      length: 1, action: 'POP', location: createLocation(url), push: go(false), replace: go(true),
      go: (delta: number) => { if (delta < 0) void nav.pop(); }, goBack: () => void nav.pop(), goForward: () => {},
      block: () => () => {}, createHref: createPath,
      listen: (listener: any) => { listeners.add(listener); return () => listeners.delete(listener); },
    };
    return history as History;
  });
  return history;
}
`);
edit('mobile/web/src/app.tsx',
  ["import { history } from '../../../src/utils/historyUtils';", "import { setHistory } from '../../../src/utils/historyUtils';\nimport { useScreenHistory } from './history';"],
  ['export function MobileApp() {\n', 'export function MobileApp() {\n  const history = useScreenHistory();\n  setHistory(history);\n']);
