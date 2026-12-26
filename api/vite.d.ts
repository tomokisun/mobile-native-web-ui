// The public API of @mnwui/vite. Written by `npm run api`; do not edit.

// ---- @mnwui/vite ----

export const MANIFEST_FILE = "mnwui.json";
export { type ManifestRoute } from '@mnwui/bridge/contract';
export { type ManifestTab } from '@mnwui/bridge/contract';
export interface MnwuiOptions {
  screensDir?: string;
  tabs?: ManifestTab[];
  routes?: ManifestRoute[];
  theme?: Theme;
  bundleVersion?: string;
  minShellVersion?: string;
  check?: boolean;
  scripts?: string | false;
  jsxInJs?: boolean;
}
export interface Theme {
  color: string;
  darkColor?: string;
  radius?: number;
}
export { mnwui as default };
export function mnwui(options?: MnwuiOptions): Plugin[];

// ---- @mnwui/vite/check ----

export interface CheckOptions {
  next?: boolean;
  isEnvDefined?: (name: string) => boolean;
}
export interface Finding {
  rule: string;
  severity: 'error' | 'warning';
  line: number;
  message: string;
}
export function checkModule(code: string, file: string, options?: CheckOptions): Finding[];

// ---- @mnwui/vite/client ----

declare module 'virtual:mnwui/screens' {
  import type { ScreenEntry } from '@mnwui/react';
  export const screens: ScreenEntry[];
  export const bundleVersion: string;
}
