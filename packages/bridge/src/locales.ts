import type { ScreenOptions, ShellLanguage, TextDirection } from './contract.ts';

/** Old codes that systems still report, and codes that stand for the same language. */
const ALIASES: Record<string, string> = { iw: 'he', in: 'id', ji: 'yi', tl: 'fil', nb: 'no' };
const RTL_LANGUAGES = new Set(['ar', 'ckb', 'dv', 'fa', 'he', 'ps', 'sd', 'ug', 'ur', 'yi']);
const RTL_SCRIPTS = new Set(['adlm', 'arab', 'hebr', 'nkoo', 'rohg', 'syrc', 'thaa']);

interface Tag { language: string; script?: string; region?: string }

function parse(tag: string): Tag {
  const [first, ...rest] = tag.toLowerCase().split(/[-_]/);
  const language = ALIASES[first] ?? first;
  // What follows a single letter is an extension.
  const end = rest.findIndex((part) => part.length === 1);
  const parts = end < 0 ? rest : rest.slice(0, end);
  const region = parts.find((part) => /^([a-z]{2}|\d{3})$/.test(part))?.toUpperCase();
  const script = parts.find((part) => /^[a-z]{4}$/.test(part))
    ?? (language === 'zh' ? (region && ['TW', 'HK', 'MO'].includes(region) ? 'hant' : 'hans') : undefined);
  return { language, script, region };
}

export function directionOf(tag: string): TextDirection {
  const { language, script } = parse(tag);
  return (script ? RTL_SCRIPTS.has(script) : RTL_LANGUAGES.has(language)) ? 'rtl' : 'ltr';
}

/**
 * Picks the first language of the user the bundle has. The region decides between translations
 * into the same language. The shells use the same rules, and packages/bridge/fixtures/locales.json
 * is the test all three share. `clock` is `h12` or `h23` when the device sets one.
 */
export function pickLanguage(locales: string[], preferred: string[], chosen?: string, clock?: string): ShellLanguage | undefined {
  if (locales.length === 0) return undefined;
  const kept = chosen && locales.includes(chosen) ? chosen : undefined;
  let locale = kept ?? locales[0];
  if (!kept) for (const tag of preferred) {
    const found = bestMatch(locales, tag);
    if (found) { locale = found; break; }
  }
  const { language } = parse(locale);
  const same = preferred.map(parse).find((tag) => tag.language === language && tag.region);
  const region = parse(locale).region ?? same?.region ?? preferred.map((tag) => parse(tag).region).find(Boolean);
  const base = parse(locale).region || !region ? locale : `${locale}-${region}`;
  // Noon is 0 on a Japanese 12 hour clock.
  const cycle = clock === 'h12' && language === 'ja' ? 'h11' : clock;
  return {
    locale,
    direction: directionOf(locale),
    formatLocale: cycle ? `${base}-u-hc-${cycle}` : base,
    locales,
    ...(kept && { chosen: kept }),
  };
}

function bestMatch(locales: string[], tag: string): string | undefined {
  const wanted = parse(tag);
  let best: { locale: string; rank: number } | undefined;
  for (const locale of locales) {
    const have = parse(locale);
    if (have.language !== wanted.language) continue;
    const region = have.region === wanted.region ? 2 : have.region === undefined ? 1 : 0;
    const rank = (have.script === wanted.script ? 3 : 0) + region;
    if (!best || rank > best.rank) best = { locale, rank };
  }
  return best?.locale;
}

type Translate = (text: string) => string;

/** Puts the translations of the manifest into the titles of a screen. */
export function translateOptions(options: ScreenOptions, t: Translate): ScreenOptions {
  const next = { ...options };
  if (next.title !== undefined) next.title = t(next.title);
  if (next.backTitle !== undefined) next.backTitle = t(next.backTitle);
  const buttons = (list: ScreenOptions['leftButtons']) => list?.map((button) => ({
    ...button,
    ...(button.title !== undefined && { title: t(button.title) }),
    ...(button.accessibilityLabel !== undefined && { accessibilityLabel: t(button.accessibilityLabel) }),
    ...(button.menu && { menu: button.menu.map((item) => ({ ...item, title: t(item.title) })) }),
  }));
  if (next.leftButtons) next.leftButtons = buttons(next.leftButtons);
  if (next.rightButtons) next.rightButtons = buttons(next.rightButtons);
  return next;
}
