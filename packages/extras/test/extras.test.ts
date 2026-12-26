import { installTestShell } from '@mnwui/bridge/testing';
import { expect, it, vi } from 'vitest';
import { clipboard, pickFiles, saveFile } from '../src/device.ts';
import { addCalendarEvent, pickContact } from '../src/organizer.ts';
import { scanCode } from '../src/scanner.ts';

it('sends content as base64, and files of the shell by their URL', async () => {
  const shell = installTestShell({ files: { save: () => ({ completed: true }) } });
  await expect(saveFile('a.txt', 'メモ')).resolves.toBe(true);
  expect(shell.calls[0].params).toEqual({ name: 'a.txt', type: 'text/plain', data: btoa(String.fromCharCode(...new TextEncoder().encode('メモ'))) });

  vi.stubGlobal('fetch', async () => new Response('x', { headers: { 'content-type': 'application/pdf; charset=x' } }));
  await saveFile('b.pdf', { url: '/__mnwui/files/1.pdf' });
  expect(shell.calls[1].params).toEqual({ name: 'b.pdf', type: 'application/pdf', url: '/__mnwui/files/1.pdf' });
  await saveFile('c.pdf', { url: '/assets/c.pdf' });
  expect(shell.calls[2].params).toEqual({ name: 'c.pdf', type: 'application/pdf', data: btoa('x') });
  vi.unstubAllGlobals();
});

it('turns a cancelled dialog into nothing', async () => {
  // Kotlin and Swift leave absent fields out; JSON null must not leak either.
  installTestShell({
    clipboard: { read: () => ({}) }, files: { pick: () => ({ files: [] }) }, scanner: { scan: () => ({}) },
    contacts: { pick: () => ({}) }, calendar: { addEvent: () => ({}) },
  });
  await expect(clipboard.read()).resolves.toBeUndefined();
  await expect(pickFiles()).resolves.toEqual([]);
  await expect(scanCode()).resolves.toBeUndefined();
  await expect(pickContact('phone')).resolves.toBeUndefined();
  await expect(addCalendarEvent({ title: 'x', start: new Date(0) })).resolves.toBeUndefined();
});
