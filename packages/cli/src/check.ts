import { checkModule, type Finding } from '@mnwui/vite/check';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { dependenciesOf, majorOf, readPackage, sourceFiles } from './project.ts';

export interface Report {
  files: number;
  findings: (Finding & { file: string })[];
}

/** Does any Vite config of the project use the Next.js adapter? */
const usesNextAdapter = (root: string) => [root, join(root, 'mobile')].filter(existsSync)
  .flatMap((dir) => readdirSync(dir).filter((f) => /^vite\..*config\.|^vite\.config\./.test(f)).map((f) => join(dir, f)))
  .some((file) => readFileSync(file, 'utf8').includes('@mnwui/adapters/next'));

export function checkProject(root: string): Report {
  const findings: Report['findings'] = checkVersions(root).map((message) => ({ file: 'package.json', line: 1, rule: 'version', severity: 'error', message }));
  const files = sourceFiles(root);
  const next = usesNextAdapter(root);
  for (const file of files) {
    for (const finding of checkModule(readFileSync(join(root, file), 'utf8'), file, { next })) findings.push({ file, ...finding });
  }
  return { files: files.length, findings };
}

function checkVersions(root: string): string[] {
  const { react, vite } = dependenciesOf(readPackage(root));
  const problems: string[] = [];
  if (!react) problems.push('react がありません。Reactアプリのフォルダを指定してください');
  else if ((majorOf(react) ?? 18) < 18) problems.push(`React ${react} は古く、動きません。18.3以降に上げます`);
  if (vite && (majorOf(vite) ?? 8) < 8) problems.push(`Vite ${vite} では、アプリの画面を組み立てられません。8に上げます`);
  return problems;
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
