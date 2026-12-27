import type { Manifest, ScreenOptions } from '@mnwui/bridge/contract';

function titlesOf(options: ScreenOptions = {}): (string | undefined)[] {
  const buttons = [...(options.leftButtons ?? []), ...(options.rightButtons ?? [])];
  return [options.title, options.backTitle, ...buttons.flatMap((b) => [b.title, b.accessibilityLabel, ...(b.menu ?? []).map((item) => item.title)])];
}

/** Titles of the manifest that a language other than the first has no translation for. */
export function untranslated({ tabs, routes, locales = [] }: Manifest): { tag: string; titles: string[] }[] {
  const titles = [...new Set([...tabs.map((tab) => tab.title), ...routes.flatMap((route) => titlesOf(route.options))])].filter((title) => title !== undefined);
  return locales.slice(1)
    .map(({ tag, strings }) => ({ tag, titles: titles.filter((title) => !Object.hasOwn(strings, title)) }))
    .filter((missing) => missing.titles.length > 0);
}
