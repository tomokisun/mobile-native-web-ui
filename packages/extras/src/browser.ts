import type { ShellHandlers } from '@mnwui/bridge/testing';
import type { FileSource } from './device.contract.ts';
import type {} from './organizer.contract.ts';
import type {} from './scanner.contract.ts';

let lock: WakeLockSentinel | undefined;

/** Stand-ins for a plain browser: `startApp({ browser: () => import('@mnwui/extras/browser') })`. */
export default {
  clipboard: {
    read: async () => ({ text: await navigator.clipboard.readText() }),
    write: ({ text }) => navigator.clipboard.writeText(text ?? ''),
  },
  files: {
    pick: ({ types, multiple }) => new Promise((resolve) => {
      const input = Object.assign(document.createElement('input'), { type: 'file', accept: types?.join() ?? '', multiple: multiple ?? false });
      input.oncancel = () => resolve({ files: [] });
      input.onchange = () => resolve({
        files: [...(input.files ?? [])].map((file) => ({ url: URL.createObjectURL(file), name: file.name, type: file.type, size: file.size })),
      });
      input.click();
    }),
    save: download,
    share: download,
  },
  display: {
    keepAwake: async ({ enabled }) => {
      await lock?.release();
      lock = enabled ? await navigator.wakeLock?.request('screen') : undefined;
    },
  },
  scanner: {
    scan: () => {
      const text = prompt('コードの内容');
      return text ? { code: { text, format: 'qr' } } : {};
    },
  },
  contacts: {
    pick: ({ field }) => {
      const value = prompt(field === 'phone' ? '電話番号' : 'メールアドレス');
      return value ? { contact: { name: value, value } } : {};
    },
  },
  calendar: { addEvent: ({ title, start }) => ({ saved: confirm(`${title}\n${new Date(start).toLocaleString()}`) }) },
} satisfies ShellHandlers;

function download({ name, type, url, data }: FileSource) {
  Object.assign(document.createElement('a'), { download: name, href: url ?? `data:${type};base64,${data}` }).click();
  return { completed: true };
}
