import { adaptersIn, checkModule, type Finding } from '@mnwui/vite/check';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { appFiles } from './graph.ts';
import { dependenciesOf, entryOf, majorOf, readPackage, sourceFiles } from './project.ts';

export interface Report {
  files: number;
  findings: (Finding & { file: string })[];
}

/** The Vite configs that build the app: its own, or the one `mnwui add` made. */
const viteConfigs = (root: string) => [root, join(root, 'mobile/web')].filter(existsSync)
  .flatMap((dir) => readdirSync(dir).filter((file) => /^vite\.(.+\.)?config\./.test(file)).map((file) => readFileSync(join(dir, file), 'utf8')))
  .join('\n');

export function checkProject(root: string): Report {
  const findings: Report['findings'] = checkVersions(root).map((message) => ({ file: 'package.json', line: 1, rule: 'version', severity: 'error', message }));
  // The app has an entry of its own, made from this one.
  const hasOwnEntry = existsSync(join(root, 'mobile/web'));
  const entry = hasOwnEntry ? entryOf(root) : undefined;
  const files = appFiles(root).filter((file) => file !== entry);
  const config = viteConfigs(root);
  const next = config.includes('@mnwui/adapters/next');
  const routers = config.includes('@mnwui/adapters/routers');
  const isEnvDefined = (name: string) => (next && name.startsWith('NEXT_PUBLIC_')) || ['REACT_APP_', 'VITE_'].some((prefix) => config.includes(`'${prefix}'`) && name.startsWith(prefix));
  const own = join(root, 'mobile/web/src');
  const adapters = adaptersIn([...files.map((file) => join(root, file)), ...(existsSync(own) ? sourceFiles(own).map((file) => join(own, file)) : [])]
    .map((path) => readFileSync(path, 'utf8')));
  for (const file of files) {
    for (const finding of checkModule(readFileSync(join(root, file), 'utf8'), file, { next, routers, isEnvDefined, adapters })) findings.push({ file, ...finding });
  }
  return { files: files.length, findings };
}

function checkVersions(root: string): string[] {
  const { react } = dependenciesOf(readPackage(root));
  if (!react) return ['react がありません。Reactアプリのフォルダを指定してください'];
  return (majorOf(react) ?? 18) < 18 ? [`React ${react} は古く、動きません。18.3以降に上げます`] : [];
}

/** Findings by rule, worst first, with the places under each. */
export function formatReport({ files, findings }: Report): string {
  if (findings.length === 0) return `${files}個のファイルを調べました。直す所はありません。`;
  const groups = new Map<string, Report['findings']>();
  for (const finding of findings) groups.set(`${finding.severity}\0${finding.message}`, [...(groups.get(`${finding.severity}\0${finding.message}`) ?? []), finding]);
  const sections = [...groups.values()].sort((a, b) => a[0].severity.localeCompare(b[0].severity) || b.length - a.length).map((group) => {
    const { severity, message, rule } = group[0];
    return `${severity === 'error' ? '✗ 動かない' : '! 注意'}  ${message} (${rule})\n${group.map(({ file, line }) => `    ${file}:${line}`).join('\n')}`;
  });
  const errors = findings.filter((f) => f.severity === 'error').length;
  return `${sections.join('\n\n')}\n\n${files}個のファイルを調べました。動かない所が${errors}か所、注意する所が${findings.length - errors}か所あります。`;
}
