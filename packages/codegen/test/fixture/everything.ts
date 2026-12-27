import type { EmptyPayload, Json, PickedImage, Rect, ToastDuration } from '@mnwui/bridge';

/** Compiled for both platforms by the SDK's tests: every kind of field an app can declare. */
export interface Everything {
  /** Like `image/*`, which opens a comment in Kotlin. */
  text: string;
  /** @int */
  count: number;
  ratio: number;
  /** Words that Swift or Kotlin reserve. */
  is: boolean;
  object?: string;
  any: Json;
  maybeAny?: Json;
  record: Record<string, Json>;
  records: Record<string, Json>[];
  tags: string[];
  numbers?: number[];
  kind: Kind;
  kinds: Kind[];
  part?: Part;
  parts: Part[];
  /** From the SDK. */
  rect?: Rect;
  images: PickedImage[];
  duration?: ToastDuration;
}

export type Kind = 'plain' | 'code-128' | '2d' | 'in';

export interface Part {
  name: string;
}

export interface EverythingModule {
  /** @version 3 */
  echo(params: Everything): Everything;
  nothing(): void;
  /** Without a result. */
  take(params: Part): void;
  make(): Part;
}

/** Unused, so nothing is generated and any type is fine. */
export type Unrelated = Map<string, number>;

declare module '@mnwui/bridge' {
  interface NativeModules {
    everything: EverythingModule;
  }
  interface NativeEvents {
    'everything.changed': Part;
    'everything.in': EmptyPayload;
  }
}
