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

export class BridgeError extends Error {
  readonly code: string;
  constructor(code: string, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'BridgeError';
    this.code = code;
  }
}
