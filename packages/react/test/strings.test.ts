import { installTestShell } from '@mnwui/bridge/testing';
import { expect, it } from 'vitest';
import * as strings from '../src/ui/strings.ts';

const shell = (locale?: string) =>
  void installTestShell({}, { platform: 'ios', language: locale ? { locale, direction: 'ltr', formatLocale: locale, locales: [locale] } : undefined });

it.each([['ar', 'إزالة'], ['pt-BR', 'Remover'], ['zh-Hant', '移除'], ['zh-CN', '移除'], ['sv', 'Remove']])('says the words of the parts in %s', (locale, word) => {
  shell(locale);
  expect(strings.remove()).toBe(word);
});

it('follows the device when the app declares no languages', () => {
  shell();
  expect(navigator.language).toMatch(/^en/);
  expect(strings.moved(2, 5)).toBe('Moved to 2 of 5');
});

it('puts the numbers where the language wants them', () => {
  shell('ja');
  expect(strings.moved(2, 5)).toBe('5件中2番目に移動しました');
});
