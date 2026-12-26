import { expect, it } from 'vitest';
import fixture from '../fixtures/locales.json' with { type: 'json' };
import { pickLanguage, translateOptions } from '../src/index.ts';

type Case = { name: string; locales: string[]; preferred: string[]; chosen?: string; clock?: string; locale: string; direction: string; formatLocale: string };

it.each(fixture.cases as Case[])('$name', ({ locales, preferred, chosen, clock, locale, direction, formatLocale }) => {
  const language = pickLanguage(locales, preferred, chosen, clock)!;
  expect(language).toMatchObject({ locale, direction, formatLocale });
  expect(language.chosen).toBe(chosen && locales.includes(chosen) ? chosen : undefined);
  // `Intl` takes every tag that comes out.
  expect(() => new Intl.DateTimeFormat(language.formatLocale)).not.toThrow();
});

it('leaves an app without languages alone', () => {
  expect(pickLanguage([], ['ar'])).toBeUndefined();
});

it('translates every title of a screen and keeps the rest', () => {
  const t = (text: string) => ({ 設定: 'Settings', 共有: 'Share', 削除: 'Delete' })[text] ?? text;
  expect(translateOptions({
    title: '設定', largeTitle: true, backTitle: '戻る',
    rightButtons: [{ id: 'a', accessibilityLabel: '共有', systemIcon: 'plus', menu: [{ id: 'd', title: '削除' }] }],
  }, t)).toEqual({
    title: 'Settings', largeTitle: true, backTitle: '戻る',
    rightButtons: [{ id: 'a', accessibilityLabel: 'Share', systemIcon: 'plus', menu: [{ id: 'd', title: 'Delete' }] }],
  });
});
