import { appState, defineScreen } from '@mnwui/react';

export default defineScreen({
  route: '/broken',
  options: { title: '失敗する画面' },
  loader: async () => { if (!appState.get('fixed')) throw new Error('offline'); },
  component: () => <p id="fixed">ok</p>,
});
