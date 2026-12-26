import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, posix } from 'node:path';
import { parseSync } from 'vite';

type Node = { type: string; start: number; end: number; [key: string]: any };

/** What the Vite config of the web app says about where its files are. */
export interface WebConfig {
  file?: string;
  /** From the web app. */
  envDir: string;
  publicDir: string;
  /** Conditions of `exports` it resolves, such as the sources of a monorepo. */
  conditions: string[];
  /** Names it gives a value at build time. */
  defines: string[];
  /** It imports SVG files as components. */
  hasSvgr: boolean;
  /** The way of its version 3: `import { ReactComponent } from './a.svg'`. */
  hasNamedSvgr?: boolean;
}

/** Reads the values that are written as plain strings. What a function works out is left at its default. */
export function readViteConfig(root: string): WebConfig {
  const config: WebConfig = { envDir: '.', publicDir: 'public', conditions: [], defines: [], hasSvgr: false };
  const file = readdirSync(root).find((name) => /^vite\.config\.[cm]?[jt]s$/.test(name));
  if (!file) return config;
  config.file = file;
  const code = readFileSync(join(root, file), 'utf8');
  config.hasSvgr = /from\s*['"]vite-plugin-svgr['"]/.test(code);
  const { program, errors } = parseSync(file, code);
  if (errors.length > 0) return config;
  const visit = (node: Node, parents: string[]) => {
    const name = node.type === 'Property' ? node.key.name ?? node.key.value : undefined;
    const { value } = node;
    if ((name === 'envDir' || name === 'publicDir') && typeof value?.value === 'string') config[name as 'envDir' | 'publicDir'] = posix.join('.', value.value).replace(/\/$/, '');
    if (name === 'define') config.defines = value.type === 'ObjectExpression' ? value.properties.map((p: Node) => p.key?.name ?? p.key?.value ?? '…') : ['…'];
    if (name === 'conditions' && parents.at(-1) === 'resolve' && value.type === 'ArrayExpression') {
      config.conditions = value.elements.map((e: Node) => e?.value).filter((v: unknown) => typeof v === 'string');
    }
    for (const key in node) {
      const child = node[key];
      for (const each of Array.isArray(child) ? child : [child]) if (typeof each?.type === 'string') visit(each, name ? [...parents, name] : parents);
    }
  };
  visit(program as unknown as Node, []);
  if (!existsSync(join(root, config.publicDir))) config.publicDir = 'public';
  return config;
}
