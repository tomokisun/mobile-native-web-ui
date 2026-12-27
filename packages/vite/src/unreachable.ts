import type { ManifestRoute, ManifestTab } from '@mnwui/bridge/contract';
import { matchRoute } from '@mnwui/bridge';
import { parseSync } from 'vite';

/** Whether a module default-exports something, which in the folder of the screens is most likely meant as a screen. */
export const exportsDefault = (code: string, file: string): boolean =>
  parseSync(file, code).program.body.some((statement) => statement.type === 'ExportDefaultDeclaration'
    || (statement.type === 'ExportNamedDeclaration' && statement.specifiers.some(({ exported }) => (exported.type === 'Identifier' ? exported.name : exported.value) === 'default')));

/** Tabs whose first screen does not exist. */
export const tabsWithoutScreen = (tabs: ManifestTab[], routes: ManifestRoute[]): ManifestTab[] =>
  tabs.filter(({ url }) => !matchRoute(routes, new URL(url, 'https://mnwui.invalid').pathname));
