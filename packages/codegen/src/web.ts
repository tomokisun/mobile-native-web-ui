import type { Contract } from './model.ts';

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
