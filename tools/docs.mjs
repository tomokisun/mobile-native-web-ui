// What the checks and the site share about the guides.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const root = join(import.meta.dirname, '..');
export const read = (path) => readFileSync(join(root, path), 'utf8');

/** The pages of the site, in the order of its menu. */
export const SITE = [
  { title: 'はじめる', docs: ['docs/guides/README.md', 'docs/guides/tutorial.md', 'docs/getting-started.md', 'docs/compatibility.md'] },
  { title: '使い方', docs: ['screens', 'navigation', 'data', 'login', 'offline', 'state', 'native', 'components', 'languages', 'accessibility'].map((name) => `docs/guides/${name}.md`).concat('docs/native-modules.md', 'docs/testing.md') },
  { title: '配る', docs: ['docs/updates.md', 'docs/monitoring.md'] },
  { title: '調べる', docs: ['docs/public-api.md'] },
  { title: 'ストアに出す', docs: ['docs/store-review.md'] },
];

/** The anchor GitHub gives a heading. */
export const slug = (heading) => heading.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/ /g, '-');

/** Links that lead to a sample's code on GitHub. The site runs the sample in their place. */
export const SAMPLES = 'site/samples/src/';
