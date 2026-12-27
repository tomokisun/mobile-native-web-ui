import { native } from '@mnwui/bridge';
import { useEffect } from 'react';
import type { FileSource, PickedFile, PickFilesParams } from './device.contract.ts';

export type * from './device.contract.ts';

export const clipboard = {
  /** Resolves with undefined when the clipboard holds no text. */
  read: async (): Promise<string | undefined> => (await native.clipboard.read()).text ?? undefined,
  write: (text: string): Promise<void> => native.clipboard.write({ text }),
};

/** Text, a Blob or File, or the URL of a picked file, a bundled asset or a download. */
export type FileContent = string | Blob | { url: string };

/** Resolves with an empty list when cancelled. */
export const pickFiles = async (params: PickFilesParams = {}): Promise<PickedFile[]> => (await native.files.pick(params)).files;

/** Lets the user choose where to save the file. Resolves with false when cancelled. */
export const saveFile = async (name: string, content: FileContent): Promise<boolean> =>
  (await native.files.save(await sourceOf(name, content))).completed;

/** Opens the share sheet with the file. */
export const shareFile = async (name: string, content: FileContent): Promise<boolean> =>
  (await native.files.share(await sourceOf(name, content))).completed;

/** Keeps the display on while the component is mounted and its screen is in view. */
export function useKeepAwake(enabled = true): void {
  useEffect(() => {
    if (!enabled) return;
    void native.display.keepAwake({ enabled: true });
    return () => void native.display.keepAwake({ enabled: false });
  }, [enabled]);
}

/** Files the shell already has on disk, which need no trip through the page. */
const SHELL_FILES = '/__mnwui/files/';

async function sourceOf(name: string, content: FileContent): Promise<FileSource> {
  if (typeof content === 'string') return sourceOf(name, new Blob([content], { type: 'text/plain' }));
  if (content instanceof Blob) return { name, type: content.type || 'application/octet-stream', data: await base64(content) };
  const response = await fetch(content.url);
  if (!response.ok) throw new Error(`${content.url}: ${response.status}`);
  const type = response.headers.get('content-type')?.split(';')[0] || 'application/octet-stream';
  if (new URL(content.url, location.href).pathname.startsWith(SHELL_FILES)) {
    void response.body?.cancel();
    return { name, type, url: content.url };
  }
  return { ...(await sourceOf(name, await response.blob())), type };
}

function base64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
