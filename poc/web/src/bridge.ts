// Envelope from docs/architecture.md (ブリッジ設計).
export type Envelope =
  | { v: 1; kind: 'call'; id: string; module: string; method: string; params: unknown }
  | { v: 1; kind: 'result'; id: string; ok: true; value: unknown }
  | { v: 1; kind: 'result'; id: string; ok: false; error: { code: string; message: string } }
  | { v: 1; kind: 'event'; topic: string; payload: unknown };

type ReplyHandler = { postMessage(message: unknown): Promise<unknown> };
type Handler = (params: any) => unknown | Promise<unknown>;

declare global {
  interface Window {
    webkit?: { messageHandlers?: { bridge?: ReplyHandler } };
    __mnwui?: { receive(envelope: Envelope): Promise<Envelope | undefined> };
  }
}

const native = (): ReplyHandler | undefined => window.webkit?.messageHandlers?.bridge;
const handlers = new Map<string, Handler>();
let seq = 0;

export const isNative = () => native() !== undefined;

/** Web → native call. Resolves with the native result value. */
export async function call<T = unknown>(module: string, method: string, params: unknown = {}): Promise<T> {
  const h = native();
  if (!h) {
    console.debug('[bridge mock] call', module, method, params);
    return undefined as T;
  }
  const envelope: Envelope = { v: 1, kind: 'call', id: `w${++seq}`, module, method, params };
  const reply = (await h.postMessage(envelope)) as Envelope;
  if (reply.kind !== 'result') throw new Error('unexpected reply');
  if (!reply.ok) throw new Error(`${reply.error.code}: ${reply.error.message}`);
  return reply.value as T;
}

/** Web → native fire-and-forget event (metrics marks, lifecycle). */
export function emit(topic: string, payload: unknown = {}): void {
  native()?.postMessage({ v: 1, kind: 'event', topic, payload } satisfies Envelope);
}

/** Registers a handler for native → web calls such as screen.render. */
export function handle(module: string, method: string, fn: Handler): void {
  handlers.set(`${module}.${method}`, fn);
}

// Native invokes this through callAsyncJavaScript and awaits the returned promise.
window.__mnwui = {
  async receive(envelope) {
    if (envelope.kind !== 'call') return undefined;
    const fn = handlers.get(`${envelope.module}.${envelope.method}`);
    if (!fn) {
      return { v: 1, kind: 'result', id: envelope.id, ok: false, error: { code: 'not_found', message: `${envelope.module}.${envelope.method}` } };
    }
    try {
      const value = await fn(envelope.params);
      return { v: 1, kind: 'result', id: envelope.id, ok: true, value };
    } catch (e) {
      return { v: 1, kind: 'result', id: envelope.id, ok: false, error: { code: 'error', message: String(e) } };
    }
  },
};
