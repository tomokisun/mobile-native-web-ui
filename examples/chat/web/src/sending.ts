import { db, type Unsent } from './db.ts';
import { Refused, server, type Message } from './server.ts';

let running: Promise<void> | undefined;
let again = false;

/** Kept on the phone first, so it survives a lost connection and the end of the app. */
export async function keep(draft: Omit<Unsent, 'clientId' | 'at'>): Promise<Unsent> {
  const clientId = [...crypto.getRandomValues(new Uint8Array(12))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  const unsent = { ...draft, clientId, at: Date.now() };
  await (await db).add('unsent', unsent);
  return unsent;
}

/**
 * Sends everything that waits, one by one and in order. The first one that does not get through
 * ends the round; the next connection or message starts another. The server knows a message by its
 * `clientId`, so one that arrived without an answer is not doubled.
 */
export function sendWaiting(onSent: (message: Message) => Promise<void>, onRefused: () => void): Promise<void> {
  again = true;
  return running ??= (async () => {
    while (again) {
      again = false;
      for (const unsent of await (await db).getAllFromIndex('unsent', 'at')) {
        if (unsent.failed) continue;
        try {
          await onSent(await send(unsent));
        } catch (error) {
          if (!(error instanceof Refused)) break;
          await (await db).put('unsent', { ...unsent, failed: true });
          onRefused();
        }
      }
    }
  })().finally(() => { running = undefined; });
}

async function send({ clientId, roomId, text, picture }: Unsent): Promise<Message> {
  if (!picture) return server.send(roomId, { clientId, text });
  const { blob, width, height } = picture;
  const uploaded = picture.uploaded ?? { url: await server.upload(blob), width, height };
  if (!picture.uploaded) await (await db).put('unsent', { clientId, roomId, text, at: (await (await db).get('unsent', clientId))!.at, picture: { ...picture, uploaded } });
  return server.send(roomId, { clientId, text, picture: uploaded });
}

export async function retry(unsent: Unsent): Promise<void> {
  await (await db).put('unsent', { ...unsent, failed: undefined });
}

export const discard = async (unsent: Unsent): Promise<void> => (await db).delete('unsent', unsent.clientId);
