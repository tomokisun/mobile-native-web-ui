import type { NativeEvents, NativeModules, WebEvents, WebModules } from './contract.ts';

export type Envelope =
  | { v: 1; kind: 'call'; id: string; module: string; method: string; params: unknown }
  | { v: 1; kind: 'result'; id: string; ok: true; value: unknown }
  | { v: 1; kind: 'result'; id: string; ok: false; error: { code: string; message: string } }
  | { v: 1; kind: 'event'; topic: string; payload: unknown };

export type ResultEnvelope = Extract<Envelope, { kind: 'result' }>;
export type CallEnvelope = Extract<Envelope, { kind: 'call' }>;

/** Turns contract methods into the async functions callers see. */
export type Client<M> = {
  readonly [K in keyof M]: {
    readonly [F in keyof M[K]]: M[K][F] extends (...args: infer A) => infer R ? (...args: A) => Promise<R> : never;
  };
};

export type NativeClient = Client<NativeModules>;
export type WebHandlers = { [K in keyof WebModules]: { [F in keyof WebModules[K]]: Client<WebModules>[K][F] } };
export type NativeTopic = keyof NativeEvents;
export type WebTopic = keyof WebEvents;

/** The codes a screen can meet. Native code of the app may add its own. */
export type BridgeErrorCode =
  /** The parameters make no sense, for example a tab that does not exist. */
  | 'bad_params'
  /** The shell has no such method. `supports()` tells beforehand. */
  | 'not_found'
  /** This device, or this app as it is configured, cannot do it. */
  | 'unavailable'
  /** The user refused a permission. Only the settings can change that. */
  | 'permission_denied'
  | 'location_failed'
  | 'storage_failed'
  /** `ShellConfiguration.session` is not set. */
  | 'no_session'
  /** Only the screen in front may do this. */
  | 'not_visible'
  | 'timeout'
  /** The page runs without a shell. */
  | 'no_shell'
  /** Anything else that native code threw. */
  | 'native_error';

export class BridgeError extends Error {
  readonly code: BridgeErrorCode | (string & {});
  constructor(code: BridgeErrorCode | (string & {}), message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'BridgeError';
    this.code = code;
  }
}
