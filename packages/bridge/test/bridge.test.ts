import { beforeEach, expect, it, vi } from 'vitest';
import type { ShellInfo } from '../src/contract.ts';

const info: ShellInfo = { platform: 'ios', sdkVersion: '1.0.0', appVersion: '1', osVersion: '26', capabilities: { 'ui.datePicker': 2 } };

beforeEach(() => {
  vi.resetModules();
  delete window.webkit;
  delete window.mnwuiBridge;
  window.__MNWUI_SHELL__ = info;
});

it('calls iOS through the reply handler', async () => {
  const postMessage = vi.fn(async (e: any) => ({ v: 1, kind: 'result', id: e.id, ok: true, value: { id: 'ok' } }));
  window.webkit = { messageHandlers: { mnwuiBridge: { postMessage } } };
  const { native } = await import('../src/index.ts');
  await expect(native.ui.alert({ buttons: [] })).resolves.toEqual({ id: 'ok' });
  expect(postMessage).toHaveBeenCalledWith({ v: 1, kind: 'call', id: 'w1', module: 'ui', method: 'alert', params: { buttons: [] } });
});

it('leaves calls of a closed screen unanswered', async () => {
  const postMessage = async (e: any) => ({ v: 1, kind: 'result', id: e.id, ok: false, error: { code: 'screen_closed', message: '' } });
  window.webkit = { messageHandlers: { mnwuiBridge: { postMessage } } };
  const { native } = await import('../src/index.ts');
  const settled = vi.fn();
  native.screen.setOptions({ title: 'late' }).then(settled, settled);
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(settled).not.toHaveBeenCalled();
});

it('matches Android results by id and answers native calls on the same port', async () => {
  const sent: any[] = [];
  window.mnwuiBridge = { postMessage: (m) => sent.push(JSON.parse(m)), onmessage: null };
  const { native, handle, on } = await import('../src/index.ts');
  const reply = (envelope: unknown) => window.mnwuiBridge!.onmessage!({ data: JSON.stringify(envelope) });

  const first = native.store.get({ key: 'a' });
  const second = native.store.get({ key: 'b' });
  reply({ v: 1, kind: 'result', id: sent[1].id, ok: true, value: { value: 2 } });
  reply({ v: 1, kind: 'result', id: sent[0].id, ok: false, error: { code: 'denied', message: 'no' } });
  await expect(second).resolves.toEqual({ value: 2 });
  await expect(first).rejects.toMatchObject({ code: 'denied', message: 'no' });

  handle('screen', 'confirmBack', async () => ({ allow: false }));
  reply({ v: 1, kind: 'call', id: 'n1', module: 'screen', method: 'confirmBack', params: {} });
  await vi.waitFor(() => expect(sent.at(-1)).toEqual({ v: 1, kind: 'result', id: 'n1', ok: true, value: { allow: false } }));

  const listener = vi.fn();
  const off = on('session.changed', listener);
  reply({ v: 1, kind: 'event', topic: 'session.changed', payload: { loggedIn: true } });
  off();
  reply({ v: 1, kind: 'event', topic: 'session.changed', payload: { loggedIn: false } });
  expect(listener.mock.calls).toEqual([[{ loggedIn: true }]]);
});

it('negotiates capabilities by version', async () => {
  const { supports } = await import('../src/index.ts');
  expect(supports('ui.datePicker', 2)).toBe(true);
  expect(supports('ui.datePicker', 3)).toBe(false);
  expect(supports('ui.alert')).toBe(false);
});

it('rejects unknown native calls', async () => {
  const { receive } = await import('../src/index.ts');
  expect(await receive({ v: 1, kind: 'call', id: 'x', module: 'a', method: 'b', params: {} }))
    .toMatchObject({ ok: false, error: { code: 'not_found' } });
});

it('delivers an event to every listener, even after one that throws', async () => {
  const postMessage = vi.fn(async () => { throw new Error('refused'); });
  window.webkit = { messageHandlers: { mnwuiBridge: { postMessage } } };
  const { on, receive } = await import('../src/index.ts');
  const listener = vi.fn();
  on('app.state', () => { throw new Error('broken'); });
  on('app.state', listener);
  await receive({ v: 1, kind: 'event', topic: 'app.state', payload: { state: 'background' } });
  expect(listener).toHaveBeenCalledOnce();
  expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ topic: 'runtime.error', payload: expect.objectContaining({ message: 'broken' }) }));
});
