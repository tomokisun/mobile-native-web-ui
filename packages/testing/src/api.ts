import { matchRoute } from '@mnwui/bridge';
import type { Device } from './device.ts';
import { answerWith, type ApiAnswer, type ApiReplies, type ApiRequest } from './situation.ts';

type RawRequest = { method: string; url: string; headers: Record<string, string>; body: string | null };

/** Finds the reply for a request. Undefined when nothing was set for it. */
export async function answerApi(replies: ApiReplies, { method, url, headers, body }: RawRequest): Promise<ApiAnswer | undefined> {
  const { origin, pathname, searchParams } = new URL(url);
  const routes = Object.entries(replies).flatMap(([key, reply]) => {
    const [, verb, base = '', pattern] = key.match(/^(?:([A-Z]+) )?(https?:\/\/[^/]+)?(\/.*)$/) ?? [];
    if (!pattern) throw new Error(`"${key}" is not like "GET /items/:id"`);
    if ((verb && verb !== method) || (base && base !== origin)) return [];
    return [{ pattern, reply, rank: (base ? 2 : 0) + (verb ? 1 : 0) }];
  });
  // Of two that match the path equally well, the first in the list wins.
  const match = matchRoute(routes.sort((a, b) => b.rank - a.rank), pathname);
  if (!match) return undefined;
  const request: ApiRequest = { method, url, params: match.params, query: searchParams, headers, body: parse(body) };
  return answerWith(match.route.reply, request);
}

function parse(body: string | null): unknown {
  if (body === null) return undefined;
  try { return JSON.parse(body); } catch { return body; }
}

export const missing = (method: string, url: string) => `No reply for ${method} ${new URL(url).pathname}. Add it to \`api\`.`;

/** Statuses that must not carry a body. */
export const hasBody = (code: number) => ![101, 204, 205, 304].includes(code);

/** Answers `fetch` from the replies and returns the function that brings the real one back. */
export function replaceFetch(device: Pick<Device, 'api' | 'online'>, onMissing: 'fail' | 'passThrough'): () => void {
  const real = globalThis.fetch;
  const fake: typeof fetch = async (input, init) => {
    const { api, online } = device;
    if (!online) throw new TypeError('Failed to fetch');
    if (!api) return real(input, init);
    const url = new URL(input instanceof Request ? input.url : input, location.href).href;
    const request = input instanceof Request ? new Request(input, init) : new Request(url, init);
    const { method, signal } = request;
    const text = method === 'GET' || method === 'HEAD' ? null : await request.clone().text();
    const answering = answerApi(api, { method, url, headers: lowerCase(request.headers), body: text || null });
    const answer = await Promise.race([answering, aborted(signal)]);
    if (answer === 'passThrough' || (!answer && onMissing === 'passThrough')) return real(input, init);
    if (!answer) throw new Error(missing(method, url));
    if (answer === 'offline') throw new TypeError('Failed to fetch');
    return new Response(hasBody(answer.status) && answer.body !== undefined ? JSON.stringify(answer.body) : null, {
      status: answer.status, headers: { 'Content-Type': 'application/json' },
    });
  };
  globalThis.fetch = fake;
  return () => { if (globalThis.fetch === fake) globalThis.fetch = real; };
}

function aborted(signal: AbortSignal | null | undefined): Promise<never> {
  return new Promise((_, reject) => {
    const fail = () => reject(signal!.reason ?? new DOMException('Aborted', 'AbortError'));
    if (signal?.aborted) fail();
    else signal?.addEventListener('abort', fail, { once: true });
  });
}

/** happy-dom hands out names as they were written. */
const lowerCase = (headers: Headers) => Object.fromEntries([...headers].map(([name, value]) => [name.toLowerCase(), value]));
