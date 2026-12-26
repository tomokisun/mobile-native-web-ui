import { existsSync, readdirSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { checkId, copyStarter, defaultNames, type AppNames } from './native.ts';

/** Makes a new app from the starter: `web/`, `ios/` and `android/`. */
export function newApp(folder: string, options: Partial<AppNames> = {}): string {
  const dir = resolve(folder);
  if (existsSync(dir) && readdirSync(dir).length > 0) throw new Error(`${folder} は空のフォルダではありません`);
  const names = { ...defaultNames(basename(dir)), ...options };
  checkId(names.id);
  copyStarter('', dir, names);
  return dir;
}
