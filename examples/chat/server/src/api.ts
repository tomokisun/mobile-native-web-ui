/** What the server and the screens agree on. The server holds the truth; `seq` counts up within a room. */

export const ME = 'me';

export interface Picture {
  /** Path on the server. */
  url: string;
  width: number;
  height: number;
}

export interface Message {
  roomId: string;
  seq: number;
  sender: string;
  /** Epoch milliseconds. */
  at: number;
  text?: string;
  picture?: Picture;
  /** Chosen by the phone that sent it, so sending the same message twice stores it once. */
  clientId?: string;
}

export interface Room {
  id: string;
  name: string;
  last: Message;
  unread: number;
}

/** Oldest first. */
export interface Page {
  messages: Message[];
  /** There are more in the direction that was asked for. */
  hasMore: boolean;
}

export interface Draft {
  clientId: string;
  text?: string;
  picture?: Picture;
}

export type ServerEvent =
  | { type: 'message'; message: Message }
  | { type: 'read'; roomId: string };
