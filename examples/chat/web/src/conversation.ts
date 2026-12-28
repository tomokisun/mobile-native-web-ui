import { allOf, db, olderThan, type Unsent } from './db.ts';
import { roomOf } from './rooms.ts';
import { server, type Message } from './server.ts';

const PAGE = 50;
/** More than this many missed messages are not worth filling in; the conversation starts over from the newest. */
const MAX_MISSED = 200;
/** How long opening waits for messages that came while the conversation was closed. */
const CATCH_UP_WAIT = 300;

export interface Shown {
  /** Oldest first, without gaps. */
  messages: Message[];
  unsent: Unsent[];
}

/** The messages of the room that is on screen. */
export class Conversation {
  shown: Shown = { messages: [], unsent: [] };
  readonly roomId: string;
  private readonly listeners = new Set<() => void>();
  private loadingOlder?: Promise<void>;
  private catchingUp?: Promise<void>;
  private nextCatchUp?: Promise<void>;

  private constructor(roomId: string) { this.roomId = roomId; }

  static async open(roomId: string): Promise<Conversation> {
    const conversation = new Conversation(roomId);
    const messages = await saved(roomId);
    conversation.show({ messages });
    await conversation.readUnsent();
    if (messages.length === 0) await conversation.startOver();
    else if (roomOf(roomId)?.last.seq !== messages.at(-1)!.seq) {
      await Promise.race([conversation.catchUp().catch(() => {}), new Promise((done) => setTimeout(done, CATCH_UP_WAIT))]);
    }
    return conversation;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  private show(next: Partial<Shown>): void {
    this.shown = { ...this.shown, ...next };
    this.listeners.forEach((listener) => listener());
  }

  async readUnsent(): Promise<void> {
    const waiting = await (await db).getAllFromIndex('unsent', 'at');
    const arrived = new Set(this.shown.messages.map((message) => message.clientId));
    this.show({ unsent: waiting.filter(({ roomId, clientId }) => roomId === this.roomId && !arrived.has(clientId)) });
  }

  get oldest(): number { return this.shown.messages[0]?.seq ?? 0; }
  get newest(): number { return this.shown.messages.at(-1)?.seq ?? 0; }

  /** False when messages between this one and the newest are missing. */
  add(message: Message): boolean {
    if (message.seq > this.newest + 1) return false;
    const unsent = this.shown.unsent.filter((u) => u.clientId !== message.clientId);
    this.show(message.seq > this.newest ? { messages: [...this.shown.messages, message], unsent } : { unsent });
    return true;
  }

  /** The server may have answered a request on its way before the newest message came, so one more follows it. */
  catchUp(): Promise<void> {
    if (!this.catchingUp) return this.catchingUp = this.fetchMissed().finally(() => { this.catchingUp = undefined; });
    return this.nextCatchUp ??= this.catchingUp.catch(() => {}).then(() => {
      this.nextCatchUp = undefined;
      return this.catchUp();
    });
  }

  private async fetchMissed(): Promise<void> {
    const { messages, hasMore } = await server.after(this.roomId, this.newest, MAX_MISSED);
    if (hasMore) return this.startOver();
    if (messages.length > 0) await save(messages);
    messages.forEach((message) => this.add(message));
  }

  private async startOver(): Promise<void> {
    const { messages } = await server.latest(this.roomId, PAGE);
    await (await db).delete('messages', allOf(this.roomId));
    await save(messages);
    this.show({ messages });
  }

  /** Loads the page before the oldest message, or everything back to `seq`. */
  loadOlder(seq?: number): Promise<void> {
    return this.loadingOlder ??= this.fetchOlder(seq).finally(() => { this.loadingOlder = undefined; });
  }

  private async fetchOlder(from?: number): Promise<void> {
    const { oldest } = this;
    if (oldest <= 1) return;
    const limit = from === undefined ? PAGE : oldest - from;
    let older = await saved(this.roomId, oldest, limit);
    if (older.length === 0) {
      older = (await server.before(this.roomId, oldest, limit)).messages;
      await save(older);
    }
    if (this.oldest === oldest) this.show({ messages: [...older, ...this.shown.messages] });
  }
}

async function saved(roomId: string, before = Infinity, limit = PAGE): Promise<Message[]> {
  const range = olderThan(roomId, before);
  const messages: Message[] = [];
  let cursor = await (await db).transaction('messages').store.openCursor(range, 'prev');
  while (cursor && messages.length < limit) {
    messages.push(cursor.value);
    cursor = await cursor.continue();
  }
  return messages.reverse();
}

async function save(messages: Message[]): Promise<void> {
  const { store, done } = (await db).transaction('messages', 'readwrite');
  for (const message of messages) void store.put(message);
  await done;
}

/** Keeps a new message, unless that would leave a gap in what is saved. */
export async function saveNew(message: Message): Promise<void> {
  const transaction = (await db).transaction(['messages', 'unsent'], 'readwrite');
  const messages = transaction.objectStore('messages');
  if (await messages.count([message.roomId, message.seq - 1])) void messages.put(message);
  if (message.clientId) void transaction.objectStore('unsent').delete(message.clientId);
  await transaction.done;
}
