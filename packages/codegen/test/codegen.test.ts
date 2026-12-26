import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { generateExtension } from '../src/index.ts';

const contract = (body: string, modules = 'a: AModule;', events = '') => `
import type { Rect, Rect as Box } from '@mnwui/bridge';
${body}
declare module '@mnwui/bridge' {
  interface NativeModules { ${modules} }
  interface NativeEvents { ${events} }
}`;
const generate = (source: string) => generateExtension({ fileName: 'native.ts', source, kotlinPackage: 'com.example' });

it('generates what the native tests compile', () => {
  const root = join(import.meta.dirname, '../../..');
  const path = 'packages/codegen/test/fixture/everything.ts';
  const { swift, kotlin } = generateExtension({ fileName: path, source: readFileSync(join(root, path), 'utf8'), kotlinPackage: 'dev.mnwui.everything' });
  expect(swift).toBe(readFileSync(join(root, 'ios/TestHost/Tests/Everything.swift'), 'utf8'));
  expect(kotlin).toBe(readFileSync(join(root, 'android/contract/src/test/kotlin/dev/mnwui/everything/Everything.kt'), 'utf8'));
});

it('leaves out code the contract does not lead to', () => {
  const { swift, kotlin } = generate(contract(`
    export interface P { rect: Rect }
    export interface Props { onPress(): void }
    export interface AModule { go(params: P): void }
    export const useA = () => 1;`));
  expect(swift).not.toContain('Props');
  expect(kotlin).toContain('import dev.mnwui.contract.Rect\n');
  expect(kotlin).not.toContain('JSONArray');
});

it.each([
  ['a bare result', contract('export interface AModule { go(): string }'), 'native.ts:3: a result must be a named interface, not string'],
  ['an unsupported field', contract('export interface P { when: Date }\nexport interface AModule { go(params: P): void }'), 'native.ts:3: unsupported type Date'],
  ['an array of arrays', contract('export interface P { grid: string[][] }\nexport interface AModule { go(params: P): void }'), 'string[][] is not supported'],
  ['inheritance', contract('export interface B { x: string }\nexport interface P extends B { y: string }\nexport interface AModule { go(params: P): void }'), 'native.ts:4: P cannot extend'],
  ['a renamed SDK type', contract('export interface P { box: Box }\nexport interface AModule { go(params: P): void }'), 'unsupported type Box'],
  ['a name the SDK has', contract('export interface AModule { go(): void }', 'ui: AModule;'), 'the SDK already has a module named ui'],
  ['an event of another module', contract('export interface P { x: string }\nexport interface AModule { go(): void }', 'a: AModule;', "'b.changed': P;"), "such as 'a.changed'"],
  ['a field named json', contract('export interface P { json: string }\nexport interface AModule { go(params: P): void }'), 'cannot be named json'],
  ['a missing module', contract('', 'a: AModule;'), 'AModule must be an interface in this file'],
  ['no modules', 'export const a = 1;', 'no modules'],
])('explains %s', (_, source, message) => {
  expect(() => generate(source)).toThrow(message);
});
