import type { ShellLanguage } from '@mnwui/bridge';
import { installTestShell } from '@mnwui/bridge/testing';
import { afterEach, expect, it } from 'vitest';
import { defineScreen, format, startApp, useLocale } from '../src/index.ts';

const arabic: ShellLanguage = { locale: 'ar', direction: 'rtl', formatLocale: 'ar-EG', locales: ['en', 'ar'], chosen: 'ar' };
const english: ShellLanguage = { locale: 'en', direction: 'ltr', formatLocale: 'en-GB-u-hc-h12', locales: ['en', 'ar'] };
const screen = defineScreen({
  route: '/',
  component: function Language() {
    const { locale, chosen, setLocale } = useLocale();
    return <button type="button" onClick={() => void setLocale(chosen ? undefined : 'ar')}>{locale}</button>;
  },
});

async function start(language?: ShellLanguage) {
  document.body.innerHTML = '<div id="root"></div>';
  const shell = installTestShell({}, { platform: 'ios', language });
  await startApp({ screens: [{ pattern: '/', presentation: 'push', load: async () => ({ default: screen }) }] });
  await shell.request('screen', 'render', { screenId: 's', url: '/', presentation: 'push', store: {} });
  return shell;
}

afterEach(() => { document.documentElement.removeAttribute('lang'); document.documentElement.removeAttribute('dir'); });

it('turns the page to the language of the shell', async () => {
  const shell = await start(arabic);
  expect(document.documentElement.lang).toBe('ar');
  expect(document.documentElement.dir).toBe('rtl');
  const button = document.querySelector('button')!;
  expect(button.textContent).toBe('ar');
  button.click();
  expect(shell.calls.at(-1)).toEqual({ method: 'app.setLocale', params: { locale: undefined } });
});

it('leaves the page alone when the app declares no languages', async () => {
  document.documentElement.lang = 'fr';
  await start();
  expect(document.documentElement.lang).toBe('fr');
  expect(document.documentElement.dir).toBe('');
  expect(document.querySelector('button')!.textContent).toBe('fr');
});

it('formats with the region and the clock of the device', async () => {
  await start(english);
  const date = new Date(2026, 11, 26, 14, 30);
  expect(format.date(date, { dateStyle: 'short' })).toBe('26/12/2026');
  expect(format.date(date, { timeStyle: 'short' })).toMatch(/^2:30\spm$/);
  expect(format.number(1234.5)).toBe('1,234.5');
  expect(format.relativeTime(date.getTime() - 300_000, date)).toBe('5 minutes ago');
  expect(format.relativeTime(date.getTime() + 86_400_000, date)).toBe('tomorrow');
  await start({ ...english, formatLocale: 'ar-EG' });
  expect(format.number(12)).toBe('١٢');
});
