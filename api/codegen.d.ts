// The public API of @mnwui/codegen. Written by `npm run api`; do not edit.

// ---- @mnwui/codegen ----

export interface ExtensionOptions {
  fileName: string;
  source: string;
  kotlinPackage?: string;
}
export function generateExtension({ fileName, source, kotlinPackage }: ExtensionOptions): {
  swift: string;
  kotlin?: string;
};
