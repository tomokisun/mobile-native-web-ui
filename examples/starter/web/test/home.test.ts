import { closeScreen, openScreen } from '@mnwui/testing/screen';
import { afterEach, expect, test } from 'vitest';

afterEach(closeScreen);

test('商品の一覧を描く', async () => {
  const home = await openScreen('/');
  expect(home.title).toBe('商品');
  expect(document.body.textContent).toContain('マグカップ');
});
