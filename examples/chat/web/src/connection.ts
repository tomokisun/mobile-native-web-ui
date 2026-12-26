import { isNative, mark, useScreenLifecycle } from '@mnwui/react';
import { useEffect, useSyncExternalStore } from 'react';
import { saveNew, type Conversation } from './conversation.ts';
import { noteMessage, refreshRooms } from './rooms.ts';
import { sendWaiting } from './sending.ts';
import { SOCKET, type Message, type ServerEvent } from './server.ts';

const RETRY_DELAYS = [300, 1000, 2000, 5000, 10_000];
const OPEN_TIMEOUT = 5000;

/**
 * Each screen has a WebView and with it a page of its own, and only the one in view is sure to
 * run. So the screen in view holds the connection, and hands over by reading what it missed.
 */
class Connection {
  /** Only a connection that failed counts as lost, so that the title does not flicker when a screen appears. */
  isOpen = true;
  conversation?: Conversation;
  private socket?: WebSocket;
  private timer?: ReturnType<typeof setTimeout>;
  private failures = 0;
  private readonly listeners = new Set<() => void>();

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  private setOpen(open: boolean): void {
    if (this.isOpen === open) return;
    this.isOpen = open;
    this.listeners.forEach((listener) => listener());
  }

  /** Always starts afresh: a socket from before the app was in the background may be dead without knowing. */
  open(): void {
    this.drop();
    const socket = this.socket = new WebSocket(SOCKET);
    this.timer = setTimeout(() => socket.close(), OPEN_TIMEOUT);
    socket.onopen = () => {
      clearTimeout(this.timer);
      this.failures = 0;
      this.setOpen(true);
      void this.catchUp();
    };
    socket.onmessage = ({ data }) => this.receive(JSON.parse(data));
    socket.onclose = () => {
      clearTimeout(this.timer);
      this.setOpen(false);
      this.timer = setTimeout(() => this.open(), RETRY_DELAYS[Math.min(this.failures++, RETRY_DELAYS.length - 1)]);
    };
  }

  close(): void {
    this.drop();
  }

  private drop(): void {
    clearTimeout(this.timer);
    if (!this.socket) return;
    this.socket.onopen = this.socket.onmessage = this.socket.onclose = null;
    this.socket.close();
    this.socket = undefined;
  }

  private async catchUp(): Promise<void> {
    await Promise.allSettled([refreshRooms(), this.conversation?.catchUp(), this.conversation?.readUnsent()]);
    await this.sendWaiting();
  }

  sendWaiting(): Promise<void> {
    return sendWaiting((message) => this.accept(message), () => void this.conversation?.readUnsent());
  }

  private receive(event: ServerEvent): void {
    if (event.type === 'message') void this.accept(event.message);
    else void refreshRooms().catch(() => {});
  }

  private async accept(message: Message): Promise<void> {
    if (message.roomId === this.conversation?.roomId && !this.conversation.add(message)) return this.conversation.catchUp();
    await Promise.all([saveNew(message), noteMessage(message)]);
  }
}

export const connection = new Connection();

/** Keeps the connection while this screen is in view. True while it works. */
export function useConnection(conversation?: Conversation): boolean {
  useEffect(() => {
    connection.conversation = conversation;
    // Browsers have no `onAppear`.
    if (!isNative()) connection.open();
    return () => connection.close();
  }, [conversation]);
  useScreenLifecycle({
    onAppear: () => connection.open(),
    onDisappear: () => connection.close(),
    onAppState: (state) => {
      mark('chat.appState', state); // PROBE
      if (state === 'active') connection.open();
      else if (state === 'background') connection.close();
    },
  });
  return useSyncExternalStore(connection.subscribe, () => connection.isOpen);
}
