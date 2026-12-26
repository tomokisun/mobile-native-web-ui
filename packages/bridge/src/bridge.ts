import type { NativeEvents, ShellInfo, WebEvents, WebModules } from './contract.ts';
import { devClient } from './dev.ts';
import { BridgeError, type Client, type Envelope, type NativeClient, type NativeTopic, type ResultEnvelope, type WebTopic } from './envelope.ts';
import type { Capability } from './generated/capabilities.ts';
import { detectTransport, type Transport } from './transport.ts';

declare global {
  interface Window { __MNWUI_SHELL__?: ShellInfo }
}

type Listener = (payload: any) => void;
type Handler = (params: any) => unknown;

const listeners = new Map<string, Set<Listener>>();
const handlers = new Map<string, Handler>();
const dev = devClient();
let seq = 0;
let transport: Transport | undefined = detectTransport(receive);
let info: ShellInfo = (typeof window !== 'undefined' && window.__MNWUI_SHELL__) || {
  platform: 'browser', sdkVersion: '0.0.0', appVersion: '0.0.0', osVersion: '', capabilities: {},
};

export const shell = (): ShellInfo => info;
export const isNative = (): boolean => info.platform !== 'browser';
export const hasTransport = (): boolean => transport !== undefined;

/** Installs the browser shell or a test double in place of a native one. */
export function installShell(next: { info: ShellInfo; transport: Transport }): void {
  info = next.info;
  transport = next.transport;
}

/** Forgets every subscription, as a new WebView would. For tests. */
export function resetBridge(): void {
  listeners.clear();
  handlers.clear();
}

/** Whether the shell implements a capability at `version` or newer. */
export function supports(capability: Capability | (string & {}), version = 1): boolean {
  const have = info.capabilities[capability];
  return typeof have === 'number' && have >= version;
}

export async function call(module: string, method: string, params: unknown = {}): Promise<unknown> {
  if (!transport) throw new BridgeError('no_shell', `${module}.${method} needs a shell`);
<<<<<<< HEAD
  const result = await transport.call({ v: 1, kind: 'call', id: `w${++seq}`, module, method, params });
  // Nobody waits for the answer: the page is about to go, and an error would count as one of the app.
  if (!result.ok && result.error.code === 'screen_closed') return new Promise(() => {});
=======
  const envelope = { v: 1, kind: 'call', id: `w${++seq}`, module, method, params } as const;
  dev?.trace('web', envelope);
  const result = await transport.call(envelope);
  dev?.trace('native', result);
>>>>>>> origin/main
  if (!result.ok) throw new BridgeError(result.error.code, result.error.message);
  return result.value;
}

/** Typed web → native calls: `native.ui.alert({ ... })`. */
export const native = new Proxy({} as Record<string, unknown>, {
  get(modules, module: string) {
    return (modules[module] ??= new Proxy({} as Record<string, unknown>, {
      get: (methods, method: string) => (methods[method] ??= (params?: unknown) => call(module, method, params)),
    }));
  },
}) as unknown as NativeClient;

/** Fire-and-forget web → native event. */
export function emit<T extends WebTopic>(topic: T, payload: WebEvents[T]): void {
  const envelope = { v: 1, kind: 'event', topic, payload } as const;
  dev?.trace('web', envelope);
  transport?.post(envelope);
}

/** Subscribes to a native → web event and returns the unsubscribe function. */
export function on<T extends NativeTopic>(topic: T, listener: (payload: NativeEvents[T]) => void): () => void {
  let set = listeners.get(topic);
  if (!set) listeners.set(topic, (set = new Set()));
  set.add(listener);
  return () => void set.delete(listener);
}

/** Answers a native → web call. */
export function handle<M extends keyof WebModules, F extends keyof WebModules[M] & string>(
  module: M, method: F, handler: Client<WebModules>[M][F],
): void {
  handlers.set(`${module}.${method}`, handler as Handler);
}

/** Entry point for everything the shell sends. */
export async function receive(envelope: Envelope): Promise<ResultEnvelope | undefined> {
  dev?.trace('native', envelope);
  const result = await deliver(envelope);
  if (result) dev?.trace('web', result);
  return result;
}

async function deliver(envelope: Envelope): Promise<ResultEnvelope | undefined> {
  if (envelope.kind === 'event') {
    for (const listener of [...(listeners.get(envelope.topic) ?? [])]) {
      // One broken listener must not keep the others, the runtime's own among them, from the event.
      try { listener(envelope.payload); } catch (error) {
        emit('runtime.error', error instanceof Error ? { message: error.message, stack: error.stack } : { message: String(error) });
      }
    }
    return undefined;
  }
  if (envelope.kind !== 'call') return undefined;
  const { id, module, method, params } = envelope;
  try {
    const handler = handlers.get(`${module}.${method}`);
    if (!handler) throw new BridgeError('not_found', `${module}.${method}`);
    return { v: 1, kind: 'result', id, ok: true, value: (await handler(params)) ?? null };
  } catch (error) {
    const code = error instanceof BridgeError ? error.code : 'error';
    const message = error instanceof Error ? error.message : String(error);
    return { v: 1, kind: 'result', id, ok: false, error: { code, message } };
  }
}

/** Epoch milliseconds, comparable with the native clock. */
export const now = (): number => performance.timeOrigin + performance.now();
