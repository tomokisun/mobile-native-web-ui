import { closeScreen, openScreen } from '@mnwui/testing/screen';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { shop } from './situations';

afterEach(closeScreen);

test('書きかけなら、閉じる前に確かめる', async () => {
  const review = await openScreen('/items/2/review', shop);
  await userEvent.type(screen.getByLabelText('感想'), '丈夫');
  expect(await review.back()).toBe(false);
  await review.change({ native: { ui: { alert: { id: 'discard' } } } });
  expect(await review.back()).toBe(true);
});

test('書いた文は、休眠しても残る', async () => {
  const review = await openScreen('/items/2/review', shop);
  await userEvent.type(screen.getByLabelText('感想'), '丈夫');
  await review.hibernate();
  expect(screen.getByLabelText<HTMLTextAreaElement>('感想').value).toBe('丈夫');
});

test('送ると、結果を渡して閉じる', async () => {
  const review = await openScreen('/items/2/review', shop);
  await userEvent.type(screen.getByLabelText('感想'), '丈夫');
  await review.press('送る');
  await vi.waitFor(() => expect(review.closed).toEqual({ result: { stars: 5, text: '丈夫' } }));
});
