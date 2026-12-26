export interface Section {
  element: HTMLElement;
  /** The heading above it. */
  anchor: string;
  page: string;
  title: string;
  text: string;
  /** Lower case and half width, for matching. */
  titleKey: string;
  textKey: string;
}
export interface Hit { section: Section; excerpt: { text: string; isHit: boolean }[] }

const MAX_HITS = 20;
const EXCERPT = 70;
/** Keeps the length, so that a place in the key is the same place in the text. */
const key = (text: string) => [...text].map((c) => {
  const plain = c.normalize('NFKC').toLowerCase();
  return plain.length === c.length ? plain : c;
}).join('');
const clean = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Splits the pages at their headings. A table row is found on its own, under the name in its first cell. */
export function readSections(pages: HTMLElement[]): Section[] {
  const sections: Section[] = [];
  const add = (element: HTMLElement, anchor: string, page: string, title: string, text: string) =>
    sections.push({ element, anchor, page, title, text, titleKey: key(title), textKey: key(text) });

  for (const page of pages) {
    const name = page.dataset.title!;
    let current: { element: HTMLElement; title: string; text: string[] } | undefined;
    const flush = () => { if (current) add(current.element, current.element.id, name, current.title, clean(current.text.join(' '))); };
    for (const element of page.querySelectorAll<HTMLElement>('h1, h2, h3, p, li, tr, pre')) {
      if (element.closest('aside') || element.parentElement!.closest('li')) continue;
      const text = clean(element.textContent!);
      if (/^H\d$/.test(element.tagName)) {
        flush();
        current = { element, title: text.replace(/#$/, ''), text: [] };
      } else if (element.tagName === 'TR') {
        const cells = [...element.querySelectorAll('td')].map((cell) => clean(cell.textContent!));
        if (cells.length > 0) add(element, current!.element.id, `${name} › ${current!.title}`, cells[0], cells.slice(1).join(' '));
      } else {
        current?.text.push(text);
      }
    }
    flush();
  }
  return sections;
}

/** The sections that hold every word, the ones with a word in the title first. */
export function find(sections: Section[], query: string): Hit[] {
  const words = key(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  return sections
    .flatMap((section) => {
      let score = 0;
      for (const word of words) {
        const at = section.titleKey.indexOf(word);
        if (at >= 0) score += section.titleKey === word ? 100 : at === 0 ? 40 : 20;
        else if (section.textKey.includes(word)) score += 1;
        else return [];
      }
      return [{ section, score }];
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_HITS)
    .map(({ section }) => ({ section, excerpt: excerpt(section, words) }));
}

function excerpt({ text, textKey }: Section, words: string[]): Hit['excerpt'] {
  const found = words.map((word) => textKey.indexOf(word)).filter((at) => at >= 0);
  const from = Math.max(0, Math.min(...found, text.length) - 15);
  const start = found.length > 0 ? from : 0;
  const parts: Hit['excerpt'] = start > 0 ? [{ text: '…', isHit: false }] : [];
  const end = Math.min(text.length, start + EXCERPT);
  let at = start;
  while (at < end) {
    const next = words.map((word) => ({ word, i: textKey.indexOf(word, at) })).filter(({ i }) => i >= 0 && i < end).sort((a, b) => a.i - b.i)[0];
    if (!next) break;
    if (next.i > at) parts.push({ text: text.slice(at, next.i), isHit: false });
    parts.push({ text: text.slice(next.i, next.i + next.word.length), isHit: true });
    at = next.i + next.word.length;
  }
  if (at < end) parts.push({ text: text.slice(at, end), isHit: false });
  if (end < text.length) parts.push({ text: '…', isHit: false });
  return parts;
}
