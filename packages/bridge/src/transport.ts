import type { Envelope, ResultEnvelope } from './envelope.ts';

/** Moves envelopes to the shell. Receiving goes through `receive` in bridge.ts. */
export interface Transport {
  call(envelope: Extract<Envelope, { kind: 'call' }>): Promise<ResultEnvelope>;
  post(envelope: Envelope): void;
}

type Receive = (envelope: Envelope) => Promise<ResultEnvelope | undefined>;
type IOSHandler = { postMessage(message: unknown): Promise<unknown> };
type AndroidPort = { postMessage(message: string): void; onmessage: ((event: { data: string }) => void) | null };

declare global {
  interface Window {
    webkit?: { messageHandlers?: { mnwuiBridge?: IOSHandler } };
    mnwuiBridge?: AndroidPort;
    __mnwui?: { receive: Receive };
  }
}

/** The transport of the shell this page runs in, or undefined in a plain browser. */
export function detectTransport(receive: Receive): Transport | undefined {
  if (typeof window === 'undefined') return undefined;
  const ios = window.webkit?.messageHandlers?.mnwuiBridge;
  if (ios) return iosTransport(ios, receive);
  if (window.mnwuiBridge) return androidTransport(window.mnwuiBridge, receive);
  return undefined;
}

// WKScriptMessageHandlerWithReply answers calls through the postMessage promise.
function iosTransport(handler: IOSHandler, receive: Receive): Transport {
  window.__mnwui = { receive };
  return {
    call: (envelope) => handler.postMessage(envelope) as Promise<ResultEnvelope>,
    // Reporting a refused event would send another one.
    post: (envelope) => void handler.postMessage(envelope).catch(() => {}),
  };
}

// WebMessageListener is one channel for both directions, so results are matched by id.
function androidTransport(port: AndroidPort, receive: Receive): Transport {
  const pending = new Map<string, (result: ResultEnvelope) => void>();
  port.onmessage = ({ data }) => {
    const envelope = JSON.parse(data) as Envelope;
    if (envelope.kind === 'result') {
      pending.get(envelope.id)?.(envelope);
      pending.delete(envelope.id);
      return;
    }
    void receive(envelope).then((result) => {
      if (result) port.postMessage(JSON.stringify(result));
    });
  };
  return {
    call: (envelope) => new Promise((resolve) => {
      pending.set(envelope.id, resolve);
      port.postMessage(JSON.stringify(envelope));
    }),
    post: (envelope) => port.postMessage(JSON.stringify(envelope)),
  };
}
