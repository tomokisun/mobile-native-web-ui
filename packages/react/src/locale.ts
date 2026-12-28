import { native, shell, type ShellLanguage, type TextDirection } from '@mnwui/bridge';

export interface Locale extends ShellLanguage {
  /**
   * Keeps the language for the next launches and draws every screen again in it. Without an
   * argument the app follows the device again.
   */
  setLocale(locale?: string): Promise<void>;
}

const setLocale = (locale?: string) => native.app.setLocale({ locale });

/** An app that does not declare its languages is in the one its page says. */
function undeclared(): ShellLanguage {
  const { lang, dir } = document.documentElement;
  const locale = lang || navigator.language;
  return { locale, direction: (dir || 'ltr') as TextDirection, formatLocale: navigator.language, locales: [] };
}

const language = () => shell().language ?? undeclared();

/** The language of the app. A page is loaded again when it changes, so it never changes while a screen is mounted. */
export const useLocale = (): Locale => ({ ...language(), setLocale });

const formatters = new Map<string, unknown>();

function cached<T>(kind: string, options: object | undefined, make: (locale: string) => T): T {
  const locale = language().formatLocale;
  const key = `${kind} ${locale} ${JSON.stringify(options)}`;
  let formatter = formatters.get(key) as T | undefined;
  if (!formatter) formatters.set(key, (formatter = make(locale)));
  return formatter;
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 31_536_000], ['month', 2_592_000], ['week', 604_800], ['day', 86_400], ['hour', 3600], ['minute', 60],
];

/** `Intl` in the language of the app, with the region and the 12 or 24 hour clock of the device. */
export const format = {
  date: (value: Date | number, options?: Intl.DateTimeFormatOptions): string =>
    cached('date', options, (locale) => new Intl.DateTimeFormat(locale, options)).format(value),
  number: (value: number, options?: Intl.NumberFormatOptions): string =>
    cached('number', options, (locale) => new Intl.NumberFormat(locale, options)).format(value),
  /** "5 minutes ago", "tomorrow". */
  relativeTime: (value: Date | number, now: Date | number = Date.now()): string => {
    const seconds = (Number(value) - Number(now)) / 1000;
    const [unit, size] = UNITS.find(([, length]) => Math.abs(seconds) >= length) ?? ['second', 1];
    return cached('relative', undefined, (locale) => new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })).format(Math.trunc(seconds / size), unit);
  },
};
