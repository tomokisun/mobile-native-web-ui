import type { Json, Presentation } from '@mnwui/bridge/contract';

/** Everything of the dev server lives under this path. `/__mnwui/files/` belongs to the shells. */
export const DEV_PATH = '/__mnwui/dev';

/** Tells the pages and the shell of one device from those of another. */
export interface Device {
  platform: string;
  osVersion: string;
  /** Known to the shell only. */
  model?: string;
}

/** What a page knows about an error. The server adds the place in the source. */
export interface ErrorReport {
  device: Device;
  url: string;
  name: string;
  message: string;
  stack: string;
  /** The module that did not load, when that is the error. Browsers do not say why. */
  module?: string;
}

export interface Frame {
  name: string;
  file: string;
  line: number;
  column: number;
}

export interface ErrorDetails {
  name: string;
  message: string;
  /** Frames of the app, nearest first. */
  stack: Frame[];
  /** The lines around the first one. */
  frame?: string;
  /** Vite has already said this in the terminal. */
  isCompileError?: boolean;
}

export interface BridgeMessage {
  from: 'web' | 'native';
  at: number;
  kind: 'call' | 'result' | 'event';
  /** Pairs a result with its call. */
  id?: string;
  name?: string;
  ok?: boolean;
  data?: Json;
}

export interface PageReport {
  device: Device;
  page: string;
  url: string;
  messages: BridgeMessage[];
}

/** Sent by a shell that loads the dev server. */
export interface ShellReport {
  device: Device;
  status: {
    screens: { id: string; url: string; phase: string; presentation: Presentation; isVisible: boolean }[];
    liveWebViews: number;
    spareWebViews: number;
    warmSpareWebViews: number;
  };
  metrics: { name: string; at: number; fields: Record<string, Json> }[];
}

export type DevEvent =
  | { type: 'bridge'; device: string; page: string; url: string; message: BridgeMessage }
  | { type: 'metric'; device: string; name: string; at: number; fields: Record<string, Json> }
  | { type: 'error'; device: string; url: string; at: number; error: ErrorDetails }
  | { type: 'status'; device: string; model?: string; status: ShellReport['status'] };
