import { BridgeError, native, on, shell, supports, type PendingWrite, type WriteOutcomeParams } from '@mnwui/bridge';
import { onlineManager } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';

/** The page gives up on a request before the shell lets another screen send the same write (60 s). */
const SEND_TIMEOUT = 30_000;
/** How long the write stays listed while `onSent` runs. */
const SENT_TIMEOUT = 5_000;
const FIRST_RETRY = 1_000;
const LAST_RETRY = 60_000;
/** Another screen is sending. It tells when it is done, unless its page froze. */
const BUSY_RETRY = 15_000;

export interface WriteContext {
  /** The same for every attempt. Send it along, so that the server can tell a repeated write. */
  id: string;
  signal: AbortSignal;
}

export interface WriteDefinition<P, R> {
  /** Kept with the write on the device. Do not change it while writes may still be waiting. */
  name: string;
  /**
   * Sends one write. A `Response` with an error status, a thrown error with such a `status`, or
   * `WriteRefused` tells whether to try again. Any other error counts as a lost connection.
   */
  send: (params: P, context: WriteContext) => Promise<R>;
  /** Runs in whichever screen sent it, before the write leaves the list. */
  onSent?: (result: R, params: P) => unknown;
}

export interface Write<P = any> {
  readonly name: string;
  /** Resolves with the id once the write is safe on the device, whether or not there is a connection. */
  send(params: P): Promise<string>;
}

export interface WaitingWrite<P = any> {
  id: string;
  name: string;
  params: P;
  createdAt: number;
  /** Why the server refused it. Only such writes need the user. */
  error?: string;
  retry(): Promise<void>;
  discard(): Promise<void>;
}

/** Throw it from `send` when sending the same write again cannot help. */
export class WriteRefused extends Error {
  override name = 'WriteRefused';
}

const definitions = new WeakMap<Write, WriteDefinition<any, any>>();
const registered = new Map<string, WriteDefinition<any, any>>();

/** A change on the server that waits on the device while there is no connection. List it in `startApp({ writes })`. */
export function defineWrite<P, R = unknown>(definition: WriteDefinition<P, R>): Write<P> {
  const { name } = definition;
  const write: Write<P> = {
    name,
    async send(params) {
      if (!registered.has(name)) throw new BridgeError('unknown_write', `${name} is missing in startApp({ writes })`);
      const id = newId();
      // The bundle can be newer than the app around it.
      if (!supports('outbox.add')) {
        const outcome = await attempt(definition, params, id);
        if (outcome.outcome !== 'sent') throw outcome.cause ?? new Error(outcome.error);
        return id;
      }
      await native.outbox.add({ id, name, data: JSON.stringify(params) ?? 'null', createdAt: Date.now() });
      void pump();
      return id;
    },
  };
  definitions.set(write, definition);
  return write;
}

/** `crypto.randomUUID` needs a secure context, which a page of a custom scheme is not. */
const newId = () => [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, '0')).join('');

interface Outcome extends Omit<WriteOutcomeParams, 'id'> {
  cause?: unknown;
}

/** Too many requests, a timeout, a missing login and trouble in the server pass. Other 4xx do not. */
const isRefusal = (status: unknown) =>
  typeof status === 'number' && status >= 400 && status < 500 && ![401, 408, 425, 429].includes(status);

/** The attempt under way. */
let abort = new AbortController();

async function attempt(definition: WriteDefinition<any, any>, params: unknown, id: string): Promise<Outcome> {
  const { signal } = abort = new AbortController();
  let result: unknown;
  try {
    result = await within(SEND_TIMEOUT, definition.send(params, { id, signal }));
  } catch (cause) {
    abort.abort();
    const { status, response } = (cause ?? {}) as { status?: unknown; response?: { status?: unknown } };
    const refused = cause instanceof WriteRefused || isRefusal(status ?? response?.status);
    return { outcome: refused ? 'refused' : 'retry', error: cause instanceof Error ? cause.message : String(cause), cause };
  }
  if (result instanceof Response && !result.ok) {
    return { outcome: isRefusal(result.status) ? 'refused' : 'retry', error: `HTTP ${result.status}` };
  }
  try {
    await within(SENT_TIMEOUT, Promise.resolve(definition.onSent?.(result, params)));
  } catch (error) {
    // The server has the write, so what follows from it must not send it again.
    console.error(error);
  }
  return { outcome: 'sent' };
}

function within<T>(ms: number, promise: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`no answer within ${ms / 1000} s`)), ms); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

let isVisible = false;
let isPumping = false;
let failures = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Sends what waits, oldest first. The first write that does not get through ends the round. */
async function pump(): Promise<void> {
  // Only the page in view is sure to run.
  if (isPumping || !isVisible || registered.size === 0) return;
  isPumping = true;
  stopTimer();
  try {
    for (;;) {
      const { write, busy } = (await native.outbox.take()) ?? {};
      if (!write) {
        if (busy) pumpLater(BUSY_RETRY);
        return;
      }
      const definition = registered.get(write.name);
      const { outcome, error }: Outcome = definition
        ? await attempt(definition, JSON.parse(write.data), write.id)
        : { outcome: 'refused', error: `this version of the app has no write called ${write.name}` };
      await native.outbox.finish({ id: write.id, outcome, error: outcome === 'refused' ? error : undefined });
      if (outcome === 'retry') return pumpLater(Math.min(FIRST_RETRY * 2 ** failures++, LAST_RETRY));
      failures = 0;
    }
  } catch {
    pumpLater(LAST_RETRY);
  } finally {
    isPumping = false;
  }
}

function pumpLater(ms: number): void {
  stopTimer();
  if (isVisible) timer = setTimeout(() => void pump(), ms);
}

function stopTimer(): void {
  clearTimeout(timer);
  timer = undefined;
}

function pumpNow(): void {
  failures = 0;
  void pump();
}

/** Connects this page to the writes the shell keeps. */
export function startWrites(writes: Write[]): void {
  registered.clear();
  isVisible = isPumping = false;
  failures = 0;
  stopTimer();
  list = [];
  for (const write of writes) registered.set(write.name, definitions.get(write)!);
  if (registered.size === 0 || !supports('outbox.add')) return;

  const setVisible = (visible: boolean) => {
    isVisible = visible;
    if (visible) pumpNow(); else stopTimer();
  };
  // A page in a browser is the whole app.
  if (shell().platform === 'browser') setVisible(true);
  on('screen.appear', () => setVisible(true));
  on('screen.disappear', () => setVisible(false));
  on('app.state', ({ state }) => { if (state === 'active') pumpNow(); });
  on('session.changed', ({ loggedIn }) => {
    // A second attempt inside it would go out with the token of the next user.
    abort.abort();
    if (loggedIn) pumpNow();
  });
  on('outbox.changed', () => {
    if (listeners.size > 0) void refresh();
    // While it waits to try again, news from another page is no reason to hurry.
    if (!timer) void pump();
  });
  onlineManager.subscribe((online) => { if (online) pumpNow(); });
}

let list: WaitingWrite[] = [];
let reading = 0;
const listeners = new Set<() => void>();

async function refresh(): Promise<void> {
  const current = ++reading;
  const { writes = [] } = (await native.outbox.list().catch(() => undefined)) ?? {};
  if (current !== reading) return;
  const known = new Map(list.map((write) => [write.id, write]));
  // The same objects as before for writes that did not change, so that their rows need not render.
  list = writes.map((write) => {
    const before = known.get(write.id);
    return before && before.error === (write.error ?? undefined) ? before : waitingWrite(write);
  });
  listeners.forEach((listener) => listener());
}

const waitingWrite = ({ id, name, data, createdAt, error }: PendingWrite): WaitingWrite => ({
  id, name, createdAt, params: JSON.parse(data), error: error ?? undefined,
  retry: async () => { await native.outbox.retry({ id }); pumpNow(); },
  discard: () => native.outbox.remove({ id }),
});

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1 && supports('outbox.add')) void refresh();
  return () => void listeners.delete(listener);
}

/** The writes the server does not have yet, oldest first, from every screen. */
export function useWaitingWrites(): WaitingWrite[];
export function useWaitingWrites<P>(write: Write<P>): WaitingWrite<P>[];
export function useWaitingWrites(write?: Write): WaitingWrite[] {
  const all = useSyncExternalStore(subscribe, () => list);
  return write ? all.filter(({ name }) => name === write.name) : all;
}
