interface FontOptions {
  weight?: string | string[];
  style?: string | string[];
  variable?: string;
  fallback?: string[];
  display?: string;
  /** Of `next/font/local`. */
  src?: string | { path: string; weight?: string; style?: string }[];
  declarations?: { prop: string; value: string }[];
}
export interface NextFont { className: string; variable: string; style: { fontFamily: string; fontWeight?: number; fontStyle?: string } }

const made = new Map<string, NextFont>();

function font(family: string, faces: string, options: FontOptions): NextFont {
  const key = JSON.stringify([family, options]);
  const known = made.get(key);
  if (known) return known;
  const id = `__mnwui_font_${made.size}`;
  const fontFamily = [`'${family}'`, ...(options.fallback ?? [])].join(', ');
  const isSingle = (value: unknown): value is string => typeof value === 'string' && !/[ .]/.test(value) && value !== 'variable';
  const style: NextFont['style'] = {
    fontFamily, ...(isSingle(options.weight) && { fontWeight: Number(options.weight) || undefined }), ...(isSingle(options.style) && { fontStyle: options.style }),
  };
  const element = document.createElement('style');
  element.textContent = `${faces}
.${id} { font-family: ${fontFamily};${style.fontWeight ? ` font-weight: ${style.fontWeight};` : ''}${style.fontStyle ? ` font-style: ${style.fontStyle};` : ''} }
${options.variable ? `.${id}_variable { ${options.variable}: ${fontFamily}; }` : ''}`;
  document.head.append(element);
  const result = { className: id, variable: options.variable ? `${id}_variable` : '', style };
  made.set(key, result);
  return result;
}

/**
 * A font of `next/font/google`. Next.js downloads it at build time; here the page asks Google Fonts
 * for it, so without a network the fallback shows.
 */
export const googleFont = (name: string) => (options: FontOptions = {}): NextFont => {
  const family = name.replaceAll('_', ' ');
  const weights = [options.weight ?? []].flat().filter((weight) => weight !== 'variable').sort((a, b) => Number(a) - Number(b));
  const hasItalic = [options.style ?? []].flat().includes('italic');
  const axes = hasItalic
    ? `:ital${weights.length > 0 ? ',wght' : ''}@${['0', '1'].map((ital) => (weights.length > 0 ? weights.map((w) => `${ital},${w}`).join(';') : ital)).join(';')}`
    : weights.length > 0 ? `:wght@${weights.join(';')}` : '';
  if (![...document.querySelectorAll('link[data-mnwui-font]')].some((link) => link.getAttribute('data-mnwui-font') === family + axes)) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replaceAll('%20', '+')}${axes}&display=${options.display ?? 'swap'}`;
    link.dataset.mnwuiFont = family + axes;
    document.head.append(link);
  }
  return font(family, '', options);
};

/** `next/font/local`. The adapter has turned the paths into URLs of files in the bundle. */
export default function localFont(options: FontOptions): NextFont {
  const files = typeof options.src === 'string' ? [{ path: options.src, weight: [options.weight].flat()[0], style: [options.style].flat()[0] }] : options.src ?? [];
  const family = `mnwui-local-${made.size}`;
  const faces = files.map(({ path, weight, style }) => `@font-face { font-family: '${family}'; src: url('${path}'); font-display: ${options.display ?? 'swap'};${weight ? ` font-weight: ${weight};` : ''}${style ? ` font-style: ${style};` : ''}${(options.declarations ?? []).map(({ prop, value }) => ` ${prop}: ${value};`).join('')} }`).join('\n');
  return font(family, faces, options);
}
