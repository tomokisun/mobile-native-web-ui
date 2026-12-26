import { installTestShell } from '@mnwui/bridge/testing';
import { startApp } from '@mnwui/react';
import { bundleVersion, screens } from 'virtual:mnwui/screens';
import { expect, test } from 'vitest';

test('商品の一覧を描く', async () => {
  document.body.innerHTML = '<div id="root"></div>';
  const shell = installTestShell();
  await startApp({ screens, bundleVersion });
  await shell.request('screen', 'render', { screenId: 's1', url: '/', presentation: 'tab-root', store: {} });
  expect(document.body.textContent).toContain('マグカップ');
});
