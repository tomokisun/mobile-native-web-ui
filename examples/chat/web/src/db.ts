import { openDB, type DBSchema } from 'idb';
import type { Message, Picture, Room } from './server.ts';

/** A message that has not reached the server yet. */
export interface Unsent {
  clientId: string;
  roomId: string;
  at: number;
  text?: string;
  picture?: { blob: Blob; width: number; height: number; /** Set once it is uploaded. */ uploaded?: Picture };
  /** The server refused it. */
  failed?: boolean;
}

interface ChatDB extends DBSchema {
  /** For each room one unbroken run up to the newest message this phone knows. */
  messages: { key: [string, number]; value: Message };
  unsent: { key: string; value: Unsent; indexes: { at: number } };
  values: { key: string; value: Room[] | Record<string, number> };
}

/** On the phone and shared by all WebViews, so conversations open without a connection. */
export const db = openDB<ChatDB>('chat', 1, {
  upgrade(database) {
    database.createObjectStore('messages', { keyPath: ['roomId', 'seq'] });
    database.createObjectStore('unsent', { keyPath: 'clientId' }).createIndex('at', 'at');
    database.createObjectStore('values');
  },
});

export const allOf = (roomId: string) => IDBKeyRange.bound([roomId, 0], [roomId, Infinity]);
export const olderThan = (roomId: string, seq: number, from = 0) => IDBKeyRange.bound([roomId, from], [roomId, seq], false, true);
