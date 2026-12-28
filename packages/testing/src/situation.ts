import { BridgeError, type Json, type NativeModules, type PlatformName } from '@mnwui/bridge';

/** What a screen finds around it. The same object works in Vitest, Playwright and Storybook. */
export interface Situation {
  /** Defaults to `ios`. */
  platform?: Exclude<PlatformName, 'browser'>;
  /** Capability versions that differ from the current shell. 0 stands for an app too old to have it. */
  capabilities?: Record<string, number>;
  /** Logged out unless it has a token. */
  session?: TestSession;
  /** `false` cuts every connection, whatever `api` says, and tells the screen (`useOnline`). */
  online?: boolean;
  /** What the server answers, by `METHOD /path/:param`. Without a method, any method. */
  api?: ApiReplies;
  /** What the shell answers, in place of the defaults: `{ ui: { alert: { id: 'delete' } } }`. */
  native?: NativeReplies;
  /** State shared by all screens (`useAppState`). */
  store?: Record<string, Json>;
  /** Encrypted storage (`useNative().storage`). */
  storage?: Record<string, string>;
}

export interface TestSession {
  token?: string;
  /** The token after a 401. The same one by default, `null` when the session cannot be refreshed. */
  refreshed?: string | null;
  /** The token `login()` ends with, or `false` when the user gives up. Defaults to `test-token`. */
  login?: string | false;
}

/** A value, or a function of the parameters. */
export type NativeReplies = {
  [M in keyof NativeModules]?: {
    [F in keyof NativeModules[M]]?: NativeModules[M][F] extends (...args: infer A) => infer R
      ? ((...args: A) => R | Promise<R>) | ([R] extends [void] ? never : R)
      : never;
  };
};

export interface ApiRequest {
  method: string;
  url: string;
  params: Record<string, string>;
  query: URLSearchParams;
  /** Names are in lower case. */
  headers: Record<string, string>;
  /** Parsed when it is JSON. */
  body: any;
}

/** JSON to answer with 200, one of the replies below, or a function that returns either. */
export type ApiReply = unknown | ((request: ApiRequest) => unknown);
export type ApiReplies = Record<string, ApiReply>;

export class Reply {
  constructor(readonly run: (request: ApiRequest) => Promise<ApiAnswer>) {}
}
export type ApiAnswer = { status: number; body: unknown } | 'offline' | 'passThrough';

/** Answers with a status code: `status(500)`, `status(422, { field: 'name' })`. */
export const status = (code: number, body?: unknown): Reply => new Reply(async () => ({ status: code, body }));

/** No connection: `fetch` rejects. */
export const offline = new Reply(async () => 'offline');

/** Lets the request through to the real server. */
export const passThrough = new Reply(async () => 'passThrough');

/** Answers after `ms`. */
export const slow = (ms: number, reply: ApiReply): Reply => new Reply(async (request) => {
  await new Promise((resolve) => setTimeout(resolve, ms));
  return answerWith(reply, request);
});

/** One reply after the other; the last one stays. */
export function inOrder(...replies: [ApiReply, ...ApiReply[]]): Reply {
  let next = 0;
  return new Reply((request) => answerWith(replies[Math.min(next++, replies.length - 1)], request));
}

export async function answerWith(reply: ApiReply, request: ApiRequest): Promise<ApiAnswer> {
  if (reply instanceof Reply) return reply.run(request);
  if (typeof reply === 'function') return answerWith(await reply(request), request);
  return { status: 200, body: reply };
}

/** A native call that fails: `{ device: { getPosition: fails('denied') } }`. */
export const fails = (code: string, message = code) => (): never => { throw new BridgeError(code, message); };
