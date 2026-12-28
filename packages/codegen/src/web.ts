import { shellOnly, type Contract } from './model.ts';

/** Method names and capability versions the web side needs at runtime. */
export function generateWeb(c: Contract, header: string): string {
  const methods = c.nativeModules.flatMap((m) => m.methods.map((x) => `  '${m.key}.${x.name}': ${x.version},`)).join('\n');
  return `${header.split('\n').map((l) => `// ${l}`).join('\n')}

/** Capability versions this SDK was built against. */
export const contractCapabilities = {
${methods}
} as const;

export type Capability = keyof typeof contractCapabilities;
`;
}

/** What extensions may refer to, so generating one needs no SDK sources. */
export function generateNames(c: Contract, header: string): string {
  const hidden = shellOnly(c);
  const types = c.types.filter((t) => !hidden.has(t.name)).map((t) => `    ${t.name}: '${t.kind}',`).join('\n');
  return `${header.split('\n').map((l) => `// ${l}`).join('\n')}
import type { SdkNames } from '../model.ts';

export const sdk: SdkNames = {
  modules: [${c.nativeModules.map((m) => `'${m.key}'`).join(', ')}],
  types: {
    EmptyPayload: 'object',
${types}
  },
};
`;
}
