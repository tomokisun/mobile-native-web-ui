import { installShell, receive, resetBridge } from './bridge.ts';
import type { NativeEvents, NativeModules, ShellInfo } from './contract.ts';
import { BridgeError, type NativeTopic, type ResultEnvelope } from './envelope.ts';
import { contractCapabilities } from './generated/capabilities.ts';

export { resetBridge };

type MaybePromise<T> = T | Promise<T>;
export type ShellHandlers = {
  [M in keyof NativeModules]?: {
    [F in keyof NativeModules[M]]?: NativeModules[M][F] extends (...args: infer A) => infer R ? (...args: A) => MaybePromise<R> : never;
  };
};

/** Backs the bridge with plain functions. Methods left out resolve to nothing. */
export function installHandlers(handlers: ShellHandlers, info: Partial<ShellInfo> = {}, onEvent?: (topic: string, payload: unknown) => void): void {
  installShell({
    info: { platform: 'browser', sdkVersion: '0.0.0', appVersion: '0.0.0', osVersion: '', capabilities: { ...contractCapabilities }, ...info },
    transport: {
      async call({ id, module, method, params }): Promise<ResultEnvelope> {
        const fn = (handlers as Record<string, Record<string, (p: unknown) => unknown>>)[module]?.[method];
        try {
          return { v: 1, kind: 'result', id, ok: true, value: await fn?.(params) };
        } catch (error) {
          const code = error instanceof BridgeError ? error.code : 'native_error';
          return { v: 1, kind: 'result', id, ok: false, error: { code, message: error instanceof Error ? error.message : String(error) } };
        }
      },
      post(envelope) {
        if (envelope.kind === 'event') onEvent?.(envelope.topic, envelope.payload);
      },
    },
  });
}

export interface TestShell {
  /** Every web → native call, oldest first, as `module.method`. */
  calls: { method: string; params: any }[];
  events: { topic: string; payload: any }[];
  /** Plays a native → web event. */
  send<T extends NativeTopic>(topic: T, payload: NativeEvents[T]): void;
  /** Plays a native → web call. */
  request(module: string, method: string, params?: unknown): Promise<ResultEnvelope>;
}

/** A shell double for unit tests. Call it once per test, before `startApp`. */
export function installTestShell(handlers: ShellHandlers = {}, info: Partial<ShellInfo> = {}): TestShell {
  resetBridge();
  const calls: TestShell['calls'] = [];
  const events: TestShell['events'] = [];
  const recorded = new Proxy({}, {
    get: (_, module: string) => new Proxy({}, {
      get: (_, method: string) => (params: unknown) => {
        calls.push({ method: `${module}.${method}`, params });
        return (handlers as any)[module]?.[method]?.(params);
      },
    }),
  });
  installHandlers(recorded, info, (topic, payload) => events.push({ topic, payload }));
  return {
    calls,
    events,
    send: (topic, payload) => void receive({ v: 1, kind: 'event', topic, payload }),
    request: async (module, method, params = {}) =>
      (await receive({ v: 1, kind: 'call', id: 'test', module, method, params }))!,
  };
}
