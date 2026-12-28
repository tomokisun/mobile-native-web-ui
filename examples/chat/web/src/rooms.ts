import { appState } from '@mnwui/react';
import { db } from './db.ts';
import { ME, server, type Message, type Room } from './server.ts';

export const ROOMS = 'rooms';
const READS = 'reads';

export const knownRooms = (): Room[] => appState.get<Room[]>(ROOMS) ?? [];
export const roomOf = (roomId: string) => knownRooms().find((room) => room.id === roomId);

async function setRooms(rooms: Room[]): Promise<void> {
  void appState.set(ROOMS, rooms as never);
  await (await db).put('values', rooms, ROOMS);
}

/** What another screen or the last start of the app left, or else what the server says. */
export async function openRooms(): Promise<void> {
  if (knownRooms().length > 0) return;
  const saved = await (await db).get('values', ROOMS) as Room[] | undefined;
  if (saved) void appState.set(ROOMS, saved as never);
  else await refreshRooms();
}

export async function refreshRooms(): Promise<void> {
  await sendReads();
  const fresh = await server.rooms();
  // A message can arrive while the list is on its way.
  await setRooms(fresh.map((room) => {
    const known = roomOf(room.id);
    return known && known.last.seq > room.last.seq ? known : room;
  }).sort(byNewest));
}

const byNewest = (a: Room, b: Room) => b.last.at - a.last.at;

export async function noteMessage(message: Message): Promise<void> {
  const room = roomOf(message.roomId);
  if (!room || room.last.seq >= message.seq) return;
  const next = { ...room, last: message, unread: message.sender === ME ? 0 : room.unread + 1 };
  await setRooms([next, ...knownRooms().filter((r) => r !== room)].sort(byNewest));
}

/** Works without a connection too; the server hears about it later. */
export async function markRead(roomId: string, seq: number): Promise<void> {
  if (!roomOf(roomId)?.unread) return;
  await setRooms(knownRooms().map((room) => (room.id === roomId ? { ...room, unread: 0 } : room)));
  const reads = await (await db).get('values', READS) as Record<string, number> | undefined;
  await (await db).put('values', { ...reads, [roomId]: seq }, READS);
  await sendReads().catch(() => {});
}

async function sendReads(): Promise<void> {
  const reads = await (await db).get('values', READS) as Record<string, number> | undefined;
  if (!reads) return;
  for (const [roomId, seq] of Object.entries(reads)) await server.read(roomId, seq);
  await (await db).delete('values', READS);
}
