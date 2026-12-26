import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2];

/** Replaces text in a file of the app, and fails when the app no longer has it. */
export function edit(file, ...changes) {
  let text = readFileSync(join(root, file), 'utf8');
  for (const [from, to] of changes) {
    if (from instanceof RegExp ? !from.test(text) : !text.includes(from)) throw new Error(`${file} has no ${from}`);
    text = from instanceof RegExp ? text.replace(from, to) : text.replaceAll(from, to);
  }
  writeFileSync(join(root, file), text);
}

export const write = (file, text) => writeFileSync(join(root, file), text);

/** Copies the styles and scripts in the head of the app's index.html that contain one of `keep` to the page of the screens. */
export function copyHead(...keep) {
  const [head] = readFileSync(join(root, 'index.html'), 'utf8').split('</head>');
  const tags = [...head.matchAll(/<(style|script)\b[\s\S]*?<\/\1>|<link\b[^>]*rel="stylesheet"[^>]*>/g)].map(([tag]) => tag);
  for (const text of keep) if (!tags.some((tag) => tag.includes(text))) throw new Error(`the head of index.html has no ${text}`);
  edit('mobile/web/index.html', ['  </head>', `${tags.filter((tag) => keep.some((text) => tag.includes(text))).join('\n')}\n  </head>`]);
}
