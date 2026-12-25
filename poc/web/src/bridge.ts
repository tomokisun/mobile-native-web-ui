// Envelope from docs/architecture.md (ブリッジ設計).
export type Envelope =
  | { v: 1; kind: 'call'; id: string; module: string; method: string; params: unknown }
  | { v: 1; kind: 'result'; id: string; ok: true; value: unknown }
  | { v: 1; kind: 'result'; id: string; ok: false; error: { code: string; message: string } }
  | { v: 1; kind: 'event'; topic: string; payload: unknown };

type ResultEnvelope = Extract<Envelope, { kind: 'result' }>;
type Handler = (params: any) => unknown | Promise<unknown>;

/** iOS: WKScriptMessageHandlerWithReply. postMessage resolves with the native reply. */
type ReplyHandler = { postMessage(message: unknown): Promise<unknown> };
/** Android: object injected by WebViewCompat.addWebMessageListener. Strings only, no reply. */
type MessagePort = { postMessage(message: string): void; onmessage: ((event: { data: string }) => void) | null };

declare global {
  interface Window {
    webkit?: { messageHandlers?: { bridge?: ReplyHandler } };
    mnwuiBridge?: MessagePort;
    __mnwui?: { receive(envelope: Envelope): Promise<Envelope | undefined> };
  }
}

/** One way to reach the shell, hiding the iOS / Android difference. */
interface Transport {
  request(envelope: Extract<Envelope, { kind: 'call' }>): Promise<ResultEnvelope>;
  post(envelope: Envelope): void;
}

function iosTransport(h: ReplyHandler): Transport {
  return {
    request: async (envelope) => (await h.postMessage(envelope)) as ResultEnvelope,
    post: (envelope) => void h.postMessage(envelope),
  };
}

function androidTransport(port: MessagePort): Transport {
  const pending = new Map<string, (result: ResultEnvelope) => void>();
  port.onmessage = (event) => {
    const envelope = JSON.parse(event.data) as Envelope;
    if (envelope.kind === 'result') {
      pending.get(envelope.id)?.(envelope);
      pending.delete(envelope.id);
    } else if (envelope.kind === 'call') {
      // Native → web call: answer with a result envelope on the same port.
      void receive(envelope).then((result) => result && port.postMessage(JSON.stringify(result)));
    }
  };
  return {
    request: (envelope) =>
      new Promise((resolve) => {
        pending.set(envelope.id, resolve);
        port.postMessage(JSON.stringify(envelope));
      }),
    post: (envelope) => port.postMessage(JSON.stringify(envelope)),
  };
}

const transport: Transport | undefined = window.webkit?.messageHandlers?.bridge
  ? iosTransport(window.webkit.messageHandlers.bridge)
  : window.mnwuiBridge
    ? androidTransport(window.mnwuiBridge)
    : undefined;

const handlers = new Map<string, Handler>();
let seq = 0;

export const isNative = () => transport !== undefined;

/** Web → native call. Resolves with the native result value. */
export async function call<T = unknown>(module: string, method: string, params: unknown = {}): Promise<T> {
  if (!transport) {
    console.debug('[bridge mock] call', module, method, params);
    return undefined as T;
  }
  const reply = await transport.request({ v: 1, kind: 'call', id: `w${++seq}`, module, method, params });
  if (!reply.ok) throw new Error(`${reply.error.code}: ${reply.error.message}`);
  return reply.value as T;
}

/** Web → native fire-and-forget event (metrics marks, lifecycle). */
export function emit(topic: string, payload: unknown = {}): void {
  transport?.post({ v: 1, kind: 'event', topic, payload });
}

/** Registers a handler for native → web calls such as screen.render. */
export function handle(module: string, method: string, fn: Handler): void {
  handlers.set(`${module}.${method}`, fn);
}

async function receive(envelope: Envelope): Promise<Envelope | undefined> {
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
}

// iOS invokes this through callAsyncJavaScript and awaits the returned promise.
window.__mnwui = { receive };
