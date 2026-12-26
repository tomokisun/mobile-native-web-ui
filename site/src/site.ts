import type { Manifest } from '@mnwui/bridge';
import { Phone, type Platform } from './phone.ts';
import { find, readSections, type Section } from './search.ts';
import './site.css';
import './phone.css';

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const pages = [...document.querySelectorAll<HTMLElement>('article')];
const manifest = JSON.parse($('#manifest').textContent!) as Manifest;

// ---- Samples ----

let platform: Platform = 'ios';
const phones = new Map<Element, Phone>();
const choosePlatform = (next: Platform) => {
  platform = next;
  for (const phone of phones.values()) phone.setPlatform(next);
};
const nearby = new IntersectionObserver((entries) => {
  for (const { isIntersecting, target } of entries) {
    if (isIntersecting && !phones.has(target)) {
      phones.set(target, new Phone(target as HTMLElement, manifest, (target as HTMLElement).dataset.start!, platform, choosePlatform));
    }
  }
}, { rootMargin: '300px' });
for (const demo of document.querySelectorAll('.demo')) nearby.observe(demo);

// ---- Pages ----

const menu = $('#menu');
const menuButton = $('#menu-button');
const toggleMenu = (isOpen: boolean) => {
  menu.toggleAttribute('data-open', isOpen);
  menuButton.setAttribute('aria-expanded', String(isOpen));
};
menuButton.onclick = () => toggleMenu(!menu.hasAttribute('data-open'));

function show(): void {
  const target = document.getElementById(location.hash.slice(1));
  const page = target?.closest('article') ?? pages[0];
  const isNew = page.hidden;
  for (const other of pages) other.hidden = other !== page;
  if (isNew) {
    for (const [demo, phone] of phones) {
      if (page.contains(demo)) continue;
      phone.dispose();
      phones.delete(demo);
    }
  }
  document.title = page.id === 'home' ? 'MobileNativeWebUI' : `${page.dataset.title} | MobileNativeWebUI`;
  for (const link of menu.querySelectorAll('a')) {
    link.toggleAttribute('data-open', link.hash === `#${page.id}`);
    if (link.hash === `#${page.id}`) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
  }
  toggleMenu(false);
  if (target && target !== page) target.scrollIntoView();
  else scrollTo(0, 0);
}
addEventListener('hashchange', show);
show();

document.addEventListener('click', async ({ target }) => {
  const button = (target as Element).closest<HTMLElement>('.copy');
  if (!button) return;
  const done = await navigator.clipboard.writeText(button.parentElement!.querySelector('pre')!.textContent!).then(() => true, () => false);
  button.textContent = done ? 'コピーしました' : 'コピーできません';
  setTimeout(() => { button.textContent = 'コピー'; }, 1500);
});

// ---- Search ----

const sections = readSections(pages);
const input = $<HTMLInputElement>('#search');
const results = $('#results');
let selected = 0;

const select = (index: number) => {
  const options = [...results.children];
  selected = Math.max(0, Math.min(index, options.length - 1));
  options.forEach((option, i) => option.setAttribute('aria-selected', String(i === selected)));
  options[selected]?.scrollIntoView({ block: 'nearest' });
  if (options[selected]?.id) input.setAttribute('aria-activedescendant', options[selected].id);
  else input.removeAttribute('aria-activedescendant');
};
const closeResults = () => {
  results.hidden = true;
  input.setAttribute('aria-expanded', 'false');
};

function open({ element: target, anchor: id }: Section): void {
  closeResults();
  input.blur();
  if (location.hash === `#${id}`) show(); else location.hash = id;
  // The hash shows the page a moment later.
  setTimeout(() => {
    target.scrollIntoView({ block: 'center' });
    target.dataset.found = '';
    setTimeout(() => delete target.dataset.found, 2000);
  }, 50);
}

function search(): void {
  if (!input.value.trim()) return closeResults();
  const hits = find(sections, input.value);
  results.replaceChildren(...hits.map(({ section, excerpt }, i) => {
    const option = document.createElement('li');
    option.id = `result-${i}`;
    option.role = 'option';
    const title = document.createElement('strong');
    title.textContent = section.title;
    const page = document.createElement('small');
    page.textContent = section.page;
    const text = document.createElement('p');
    for (const { text: part, isHit } of excerpt) text.append(isHit ? Object.assign(document.createElement('mark'), { textContent: part }) : part);
    option.append(title, page, text);
    option.onpointerdown = (event) => event.preventDefault();
    option.onclick = () => open(section);
    return option;
  }));
  if (hits.length === 0) results.append(Object.assign(document.createElement('li'), { className: 'none', textContent: '見つかりません' }));
  results.hidden = false;
  input.setAttribute('aria-expanded', 'true');
  select(0);
}
input.oninput = search;
input.onfocus = search;
input.onblur = closeResults;
input.onkeydown = (event) => {
  // Enter also ends the conversion of Japanese input.
  if (event.isComposing) return;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    select(selected + (event.key === 'ArrowDown' ? 1 : -1));
  } else if (event.key === 'Enter') {
    (results.children[selected] as HTMLElement | undefined)?.click();
  } else if (event.key === 'Escape') {
    input.blur();
  }
};
addEventListener('keydown', (event) => {
  if (event.key !== '/' || (event.target as Element).matches('input, textarea')) return;
  event.preventDefault();
  input.focus();
});
