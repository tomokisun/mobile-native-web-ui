import type { Json, ManifestRoute, Presentation, ScreenOptions } from '@mnwui/bridge';
import type { ComponentType } from 'react';

export interface LoaderArgs {
  url: string;
  params: Record<string, string>;
  query: URLSearchParams;
  /** The values of `useScreenState` from before, when the screen comes back after hibernation or a process kill. */
  restored?: Record<string, Json>;
}

export type Loader = (args: LoaderArgs) => unknown;

/**
 * One screen, one route. `route`, `presentation`, `options`, `preload` and `native` are
 * read at build time to produce the route manifest, so they must be literals.
 */
export interface ScreenDefinition<L extends Loader = Loader> {
  route: string;
  presentation?: Presentation;
  options?: ScreenOptions;
  /** Spare WebViews evaluate the screen ahead, and touching a link to it starts its loader. */
  preload?: boolean;
  native?: string;
  /** Runs as soon as the shell asks for the screen, before the push animation. */
  loader?: L;
  component: ComponentType;
  /** Shown when the loader outlives the shell's ready timeout. Without it the shell shows a spinner. */
  skeleton?: ComponentType;
}

export function defineScreen<L extends Loader>(definition: ScreenDefinition<L>): ScreenDefinition<L> {
  return definition;
}

/** A row of `virtual:mnwui/screens`: the manifest entry plus the lazy chunk. */
export interface ScreenEntry extends ManifestRoute {
  load(): Promise<{ default: ScreenDefinition<any> }>;
}
