import { native, on, type AccessToken } from '@mnwui/bridge';

const EXPIRY_MARGIN = 30_000;
let cached: Promise<AccessToken> | undefined;

/** The short-lived token the shell issues. Undefined when logged out. */
export async function getAccessToken(options: { forceRefresh?: boolean } = {}): Promise<string | undefined> {
  const known = await cached?.catch(() => undefined);
  const expired = known?.expiresAt !== undefined && known.expiresAt - EXPIRY_MARGIN < Date.now();
  if (options.forceRefresh || !known?.token || expired) cached = native.session.getAccessToken(options);
  return (await cached)?.token;
}

/** `fetch` with the access token attached. A 401 refreshes the token once. */
export async function authFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const send = async (forceRefresh: boolean) => {
    const token = await getAccessToken({ forceRefresh });
    const headers = new Headers(init.headers ?? (input instanceof Request ? input.headers : undefined));
    if (token) headers.set('Authorization', `Bearer ${token}`);
    return fetch(input instanceof Request ? input.clone() : input, { ...init, headers });
  };
  const response = await send(false);
  return response.status === 401 ? send(true) : response;
}

export function startAuth(): void {
  on('session.changed', () => { cached = undefined; });
}
