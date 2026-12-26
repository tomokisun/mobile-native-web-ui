import { expect, it } from 'vitest';
import { manifestTheme, themeCss } from '../src/theme.ts';

/** The variables a rule sets, by selector. The dark ones follow the light ones. */
function rules(css: string) {
  return [...css.matchAll(/(:root:root:root(?:\[[^\]]+\])?) \{ ([^}]*) \}/g)]
    .map(([, , body]) => Object.fromEntries([...body.matchAll(/--mnwui-([\w-]+): ([^;]+);/g)].map(([, name, value]) => [name, value])));
}

it('takes the colour as it is on iOS and makes a Material scheme on Android', () => {
  const [ios, android, iosDark, androidDark] = rules(themeCss({ color: '#6750a4', radius: 20 }));
  expect(ios).toEqual({ tint: '#6750a4', 'on-tint': '#fff', 'group-radius': '20px', 'card-radius': '20px' });
  // As Material Theme Builder has it for this seed.
  expect(android).toMatchObject({ tint: '#65558f', 'on-tint': '#ffffff', tonal: '#e8def8', background: '#fdf7ff', 'group-radius': '0px' });
  expect(androidDark).toMatchObject({ tint: '#cfbdfe', background: '#141218' });
  expect(iosDark.tint).not.toBe('#6750a4');
});

it('keeps text on the colour readable', () => {
  expect(rules(themeCss({ color: '#ffd60a' }))[0]['on-tint']).toBe('#000');
  expect(rules(themeCss({ color: '#0a7d4f' }))[0]['on-tint']).toBe('#fff');
});

it('uses the given dark colour, and keeps one that already reads well', () => {
  expect(rules(themeCss({ color: '#003366', darkColor: '#66aaff' }))[2].tint).toBe('#66aaff');
  expect(rules(themeCss({ color: '#ffd60a' }))[2].tint).toBe('#ffd60a');
});

it('rejects what is not a colour', () => {
  expect(() => themeCss({ color: 'green' })).toThrow('`green`');
});

it('gives the native bars the colours of the kit', () => {
  const theme = { color: '#6750a4' };
  const [, android, iosDark, androidDark] = rules(themeCss(theme));
  const bars = manifestTheme(theme);
  expect(bars.ios).toEqual({ light: { accent: '#6750a4' }, dark: { accent: iosDark.tint } });
  for (const [bar, kit] of [[bars.android.light, android], [bars.android.dark, androidDark]] as const) {
    expect(bar).toMatchObject({ primary: kit.tint, background: kit.background, onSurface: kit.label, secondaryContainer: kit.tonal });
  }
  expect(bars.android.light.surfaceContainer).toBe('#f2ecf4');
});
