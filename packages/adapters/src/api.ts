import { authFetch, getAccessToken } from '@mnwui/react';

export interface ApiOptions {
  /** Sends the access token of the shell with every request, like `authFetch()`. */
  auth?: boolean;
}

/**
 * Sends requests for a path of the web app to its server: with `{ '/api': 'https://shop.example.com' }`,
 * `fetch('/api/items')` goes to `https://shop.example.com/api/items`. In an app the path alone would
 * lead into the bundle. A prefix that ends with a dot, like `/shop.v1.` for gRPC-Web, covers all that starts with it. Covers `fetch` and `XMLHttpRequest`, and with it axios. Call it before
 * `startApp`. The server has to allow the origins of the app (CORS). Cookies are never sent.
 */
export function connectApi(servers: Record<string, string>, { auth = false }: ApiOptions = {}): void {
  const prefixes = Object.keys(servers).sort((a, b) => b.length - a.length);
  const toServer = (input: string | URL): string | undefined => {
    const url = new URL(input, location.href);
    if (url.origin !== new URL(location.href).origin) return undefined;
    const prefix = prefixes.find((p) => url.pathname === p || url.pathname.startsWith(/[/.]$/.test(p) ? p : `${p}/`));
    return prefix === undefined ? undefined : servers[prefix].replace(/\/$/, '') + url.pathname + url.search;
  };

  const browserFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = toServer(input instanceof Request ? input.url : input);
    if (url === undefined) return browserFetch(input, init);
    // A mode like `same-origin` would block it.
    const options: RequestInit = { ...init, mode: 'cors', credentials: 'omit' };
    if (input instanceof Request) {
      options.method ??= input.method;
      options.headers ??= input.headers;
      options.signal ??= input.signal;
      if (options.body === undefined && !/^(GET|HEAD)$/i.test(options.method)) options.body = await input.clone().blob();
    }
    return auth ? authFetch(url, options) : browserFetch(url, options);
  };

  const { open, send } = XMLHttpRequest.prototype;
  const waiting = new WeakSet<XMLHttpRequest>();
  XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, method: string, input: string | URL, isAsync: boolean = true, user?: string | null, password?: string | null) {
    const url = toServer(input);
    if (url !== undefined && auth && isAsync) waiting.add(this); else waiting.delete(this);
    open.call(this, method, url ?? input, isAsync, user, password);
  } as typeof open;
  XMLHttpRequest.prototype.send = function (this: XMLHttpRequest, body) {
    if (!waiting.delete(this)) return send.call(this, body);
    void getAccessToken().catch(() => undefined).then((token) => {
      // Aborted meanwhile.
      if (this.readyState !== XMLHttpRequest.OPENED) return;
      if (token) this.setRequestHeader('Authorization', `Bearer ${token}`);
      send.call(this, body);
    });
  };
}
