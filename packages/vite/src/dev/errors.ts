import { readFileSync } from 'node:fs';
import { SourceMap } from 'node:module';
import { relative } from 'node:path';
import type { DevEnvironment, EnvironmentModuleNode } from 'vite';
import type { ErrorDetails, ErrorReport, Frame } from './protocol.ts';

/** `    at Item (http://host/src/item.tsx?t=1:35:11)` in Chromium, `Item@http://host/src/item.tsx:35:11` in WebKit. */
const FRAME = /^\s*(?:at (?:async )?(?:(.*?) \()?|(.*?)@)(https?:\/\/[^\s)]+):(\d+):(\d+)\)?$/;
const isPackage = (file: string) => /[\\/]node_modules[\\/]/.test(file);

/** Finds the place in the source. `isSdk` tells the files nobody using the SDK can change. */
export async function explain(environment: DevEnvironment, report: ErrorReport, isSdk: (file: string) => boolean): Promise<ErrorDetails> {
  const compile = report.module === undefined ? undefined : await findCompileError(environment, report.module);
  if (compile) {
    const { message, id, loc } = compile;
    const frame = compile.frame && plain(compile.frame);
    const file = loc?.file ?? id;
    return {
      name: 'Error', message: stripFrame(plain(message), frame), frame, isCompileError: true,
      stack: file && loc ? [{ name: '', file, line: loc.line, column: loc.column }] : [],
    };
  }
  const frames: Frame[] = [];
  for (const line of report.stack.split('\n')) {
    const match = FRAME.exec(line);
    const frame = match && await locate(environment, match[1] ?? match[2] ?? '', match[3], Number(match[4]), Number(match[5]));
    if (frame && !isPackage(frame.file) && !isSdk(frame.file)) frames.push(frame);
  }
  return { name: report.name, message: report.message, stack: frames, frame: frames[0] && codeFrame(frames[0]) };
}

async function locate(environment: DevEnvironment, name: string, url: string, line: number, column: number): Promise<Frame | undefined> {
  const { pathname } = new URL(url);
  const module = await environment.moduleGraph.getModuleByUrl(decodeURI(pathname));
  const map = module?.transformResult?.map;
  if (!module?.file || !map || !('mappings' in map) || !map.mappings) return undefined;
  const entry = new SourceMap({ ...map, file: module.file, sourceRoot: '' } as ConstructorParameters<typeof SourceMap>[0]).findEntry(line - 1, column - 1);
  if (!('originalLine' in entry) || entry.originalLine === undefined) return undefined;
  return { name, file: module.file, line: entry.originalLine + 1, column: entry.originalColumn + 1 };
}

function codeFrame({ file, line, column }: Frame): string | undefined {
  let source: string[];
  try { source = readFileSync(file, 'utf8').split('\n'); } catch { return undefined; }
  const first = Math.max(1, line - 2);
  const width = String(line + 2).length;
  const rows = source.slice(first - 1, line + 2).flatMap((text, i) => {
    const row = `${first + i === line ? '>' : ' '} ${String(first + i).padStart(width)} | ${text}`;
    return first + i === line ? [row, `  ${' '.repeat(width)} | ${' '.repeat(column - 1)}^`] : [row];
  });
  return `${rows.join('\n')}\n`;
}

interface CompileError extends Error {
  id?: string;
  frame?: string;
  loc?: { file?: string; line: number; column: number };
}

/** Compiles a module and what it imports, because a browser only says that the import failed. */
async function findCompileError(environment: DevEnvironment, url: string, seen = new Set<string>()): Promise<CompileError | undefined> {
  if (seen.has(url)) return undefined;
  seen.add(url);
  try {
    await environment.transformRequest(url);
  } catch (error) {
    return error as CompileError;
  }
  const module = await environment.moduleGraph.getModuleByUrl(url);
  for (const { url: next, file } of module?.importedModules ?? new Set<EnvironmentModuleNode>()) {
    if (isPackage(file ?? next) || /^\/@(vite|react-refresh)/.test(next)) continue;
    const error = await findCompileError(environment, next, seen);
    if (error) return error;
  }
  return undefined;
}

/** Without the colours for the terminal. */
const plain = (text: string) => text.replace(/\x1b\[[\d;]*m/g, '');
const stripFrame = (message: string, frame?: string) => (frame ? message.replace(frame, '') : message).trim();

/** For the terminal. */
export function describe({ name, message, stack, frame }: ErrorDetails, root: string): string {
  const places = stack.map((f) => `    ${`${f.name} ${relative(root, f.file)}:${f.line}:${f.column}`.trim()}`);
  return [`${name}: ${message}`, ...places.slice(0, 1), ...(frame ? [frame.trimEnd()] : []), ...places.slice(1)].join('\n');
}
