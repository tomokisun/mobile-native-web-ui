import { Hct, SchemeTonalSpot, argbFromHex, hexFromArgb, lstarFromArgb } from '@material/material-color-utilities';

export interface Theme {
  /**
   * The colour of the brand, as `#rrggbb`. iOS takes it as the tint. Android gets a whole Material 3
   * scheme made from it, the same as Material Theme Builder makes, so its tint is a close relative.
   */
  color: string;
  /** The tint in dark mode on iOS. By default `color`, lightened until it can be read on black. */
  darkColor?: string;
  /** Roundness of groups of rows on iOS and of cards, in pixels. */
  radius?: number;
}

type Variables = Record<string, string>;

/** Contrast of two lightnesses (L*, 0 to 100) as WCAG counts it. */
function contrast(a: number, b: number): number {
  const luminance = (l: number) => (l > 8 ? ((l + 16) / 116) ** 3 : l / 903.3);
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

const lightness = (hex: string) => lstarFromArgb(argbFromHex(hex));
/** Text on the colour. White as in native apps, unless it can't be read. */
const textOn = (hex: string) => (contrast(lightness(hex), 100) >= 3 ? '#fff' : '#000');

function readableOnBlack(hex: string): string {
  const color = Hct.fromInt(argbFromHex(hex));
  while (contrast(color.tone, 0) < 4.5) color.tone += 1;
  return hexFromArgb(color.toInt());
}

function android(seed: string, dark: boolean): Variables {
  const scheme = new SchemeTonalSpot(Hct.fromInt(argbFromHex(seed)), dark, 0);
  const hex = (argb: number) => hexFromArgb(argb);
  return {
    tint: hex(scheme.primary),
    on: hex(scheme.primary),
    'on-tint': hex(scheme.onPrimary),
    tonal: hex(scheme.secondaryContainer),
    'on-tonal': hex(scheme.onSecondaryContainer),
    segment: hex(scheme.secondaryContainer),
    outline: hex(scheme.outline),
    background: hex(scheme.surface),
    fill: hex(scheme.surfaceContainerHighest),
    label: hex(scheme.onSurface),
    secondary: hex(scheme.onSurfaceVariant),
    pressed: `${hex(scheme.onSurface)}1a`,
  };
}

const rule = (selector: string, variables: Variables) =>
  `${selector} { ${Object.entries(variables).map(([name, value]) => `--mnwui-${name}: ${value};`).join(' ')} }`;

/** The variables of the UI kit for a theme. */
export function themeCss({ color, darkColor, radius }: Theme): string {
  for (const value of [color, darkColor]) {
    if (value !== undefined && !/^#[0-9a-f]{6}$/i.test(value)) throw new Error(`mnwui: \`${value}\` in \`theme\` has to be a colour such as #0a7d4f`);
  }
  // Repeated, so that they win over the kit's own values, which name a platform or an iOS version.
  const [ios, material] = [':root:root:root', ":root:root:root[data-platform='android']"];
  const night = darkColor ?? readableOnBlack(color);
  return [
    rule(ios, { tint: color, 'on-tint': textOn(color), ...(radius !== undefined && { 'group-radius': `${radius}px`, 'card-radius': `${radius}px` }) }),
    // Groups of rows have no corners on Android.
    rule(material, { ...android(color, false), 'group-radius': '0px' }),
    `@media (prefers-color-scheme: dark) { ${rule(ios, { tint: night, 'on-tint': textOn(night) })} ${rule(material, android(color, true))} }`,
  ].join('\n');
}
