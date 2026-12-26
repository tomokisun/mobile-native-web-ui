import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

const adb = (...args) => execFileSync('adb', args, { maxBuffer: 64 * 1024 * 1024 });
const shell = (...args) => adb('shell', ...args).toString();

/** Drives a debug build with real touches, and reads its WebViews over DevTools to find what to touch. */
export class Device {
  constructor(id, port = 9333) { this.id = id; this.port = port; this.shots = 0; }

  async launch() {
    adb('logcat', '-c');
    shell('am', 'start', '-W', '-n', `${this.id}/${this.id}.MainActivity`);
    const pid = shell('pidof', this.id).trim();
    adb('forward', `tcp:${this.port}`, `localabstract:webview_devtools_remote_${pid}`);
  }

  /** The WebViews on the display, with where they are on it. Spare ones have no size or are not attached. */
  async pages() {
    const targets = await fetch(`http://127.0.0.1:${this.port}/json`).then((r) => r.json()).catch(() => []);
    return targets.filter((t) => t.type === 'page').map((t) => {
      let view = {};
      try { view = JSON.parse(t.description); } catch { /* No view yet. */ }
      return { id: t.id, socket: t.webSocketDebuggerUrl, view };
    });
  }

  async evaluate(page, expression) {
    const socket = new WebSocket(page.socket);
    try {
      return await Promise.race([
        new Promise((resolve, reject) => {
          socket.onopen = () => socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }));
          socket.onerror = () => reject(new Error('DevTools refused the connection'));
          socket.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id === 1) resolve(m.result?.result?.value); };
        }),
        sleep(3000).then(() => undefined),
      ]);
    } finally { socket.close(); }
  }

  /**
   * Waits for an element that a touch would reach, on any WebView of the display. `text` has to be part of its
   * text or label. Returns the middle of it in display pixels. A covered screen is still attached and visible to
   * Android, so when it could match too, `on` says how the text of the right page begins.
   */
  async find(selector, text = '', on = '', timeout = 20000) {
    const expression = `(() => {
      if (!document.body.innerText.trim().startsWith(${JSON.stringify(on)})) return;
      const label = (e) => (e.getAttribute('aria-label') ?? '') + ' ' + (e.getAttribute('placeholder') ?? '') + ' ' + e.textContent;
      for (const e of document.querySelectorAll(${JSON.stringify(selector)})) {
        if (!label(e).includes(${JSON.stringify(text)})) continue;
        const r = e.getBoundingClientRect();
        const x = r.x + r.width / 2, y = Math.min(r.y + r.height / 2, innerHeight - 1);
        const hit = document.elementFromPoint(x, y);
        if (r.width && hit && (e.contains(hit) || hit.contains(e))) return { x, y, ratio: devicePixelRatio };
      }
    })()`;
    for (const end = Date.now() + timeout; Date.now() < end; await sleep(300)) {
      for (const page of await this.pages()) {
        if (!page.view.attached || !page.view.visible || !page.view.width) continue;
        const at = await this.evaluate(page, expression).catch(() => undefined);
        if (at) return { page, x: Math.round(page.view.screenX + at.x * at.ratio), y: Math.round(page.view.screenY + at.y * at.ratio) };
      }
    }
    for (const page of await this.pages()) console.log(JSON.stringify(page.view), await this.evaluate(page, 'document.body.innerText.slice(0, 300)').catch(String));
    await this.shot('missing');
    throw new Error(`Nothing on the display matches ${selector} "${text}"`);
  }

  /** Waits until no page on the display has the element. */
  async gone(selector, text, timeout = 10000) {
    const expression = `[...document.querySelectorAll(${JSON.stringify(selector)})].some((e) => e.textContent.includes(${JSON.stringify(text)}))`;
    for (const end = Date.now() + timeout; Date.now() < end; await sleep(300)) {
      const pages = (await this.pages()).filter(({ view }) => view.attached && view.visible && view.width);
      const found = await Promise.all(pages.map((page) => this.evaluate(page, expression).catch(() => undefined)));
      if (pages.length > 0 && found.every((has) => has === false)) return;
    }
    await this.shot('still-there');
    throw new Error(`${selector} "${text}" is still on the display`);
  }

  async tap(selector, text, on) {
    const { x, y } = await this.find(selector, text, on);
    // Let a transition end, then look again, because the element may have moved.
    await sleep(500);
    const now = await this.find(selector, text, on).catch(() => ({ x, y }));
    shell('input', 'tap', String(now.x), String(now.y));
  }

  type(text) { shell('input', 'text', text.replaceAll(' ', '%s')); }
  back() { shell('input', 'keyevent', 'BACK'); }

  async shot(name) {
    await sleep(1200);
    mkdirSync('shots', { recursive: true });
    writeFileSync(`shots/${this.id}-${String(++this.shots).padStart(2, '0')}-${name}.png`, adb('exec-out', 'screencap', '-p'));
  }

  /** What the pages and the app complained about. */
  errors() {
    return adb('logcat', '-d').toString().split('\n')
      .filter((line) => /AndroidRuntime: FATAL|chromium: .*(Uncaught|ERROR:CONSOLE)|render_failed/.test(line) && !/ERR_NAME_NOT_RESOLVED|ERR_INTERNET/.test(line));
  }
}
