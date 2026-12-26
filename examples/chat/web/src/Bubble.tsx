import { memo } from 'react';
import { Avatar } from './Avatar.tsx';
import type { Unsent } from './db.ts';
import { ME, server, type Message, type Picture } from './server.ts';
import { dayOf, isSameDay, timeOf } from './time.ts';

/** What a bubble shows, whether the message has been sent or not. */
export interface Entry {
  key: string;
  seq?: number;
  sender: string;
  at: number;
  text?: string;
  picture?: Picture;
  unsent?: Unsent;
}

/** The phone's own copy of a picture stays on screen after it was sent, instead of loading again. */
const previews = new Map<string, string>();

export const entryOf = ({ seq, clientId, sender, at, text, picture }: Message): Entry => {
  const preview = clientId && previews.get(clientId);
  return { key: clientId ?? String(seq), seq, sender, at, text, picture: picture && preview ? { ...picture, url: preview } : picture };
};

export function entryOfUnsent(unsent: Unsent): Entry {
  const { clientId, at, text, picture } = unsent;
  if (picture && !previews.has(clientId)) previews.set(clientId, URL.createObjectURL(picture.blob));
  return { key: clientId, sender: ME, at, text, unsent, picture: picture && { url: previews.get(clientId)!, width: picture.width, height: picture.height } };
}

/** Messages of one person within a few minutes read as one. */
const joins = (a: Entry | undefined, b: Entry | undefined) =>
  a !== undefined && b !== undefined && a.sender === b.sender && Math.abs(a.at - b.at) < 180_000 && isSameDay(a.at, b.at);

export interface BubbleProps {
  entry: Entry;
  previous?: Entry;
  next?: Entry;
  /** In a room with only one other person the name says nothing. */
  isGroup: boolean;
}

export const Bubble = memo(function Bubble({ entry, previous, next, isGroup }: BubbleProps) {
  const { sender, text, picture, at, unsent } = entry;
  const isMine = sender === ME;
  const startsRun = !joins(previous, entry);
  const endsRun = !joins(entry, next);
  return (
    <li className="entry">
      {(!previous || !isSameDay(previous.at, at)) && <h2 className="day">{dayOf(at)}</h2>}
      <div className={`line ${isMine ? 'mine' : 'theirs'}${startsRun ? ' starts' : ''}`}>
        {!isMine && isGroup && (startsRun ? <Avatar name={sender} small /> : <span className="avatar-small" />)}
        <div className="column">
          {startsRun && <span className={isMine || !isGroup ? 'unseen' : 'sender'}>{isMine ? '自分' : sender}</span>}
          {picture
            ? <button type="button" className="picture" data-key={entry.key}><img className="bubble" src={server.urlOf(picture)} width={picture.width} height={picture.height} alt="写真" /></button>
            : <p className="bubble" data-key={entry.key}>{text}</p>}
        </div>
        {unsent?.failed && <button type="button" className="state failed" data-key={entry.key} aria-label="送信できませんでした" />}
        {unsent
          ? !unsent.failed && <span className="state" role="img" aria-label="送信待ち" />
          : endsRun && <time className="state-time">{timeOf(at)}</time>}
      </div>
    </li>
  );
}, (a, b) => same(a.entry, b.entry) && same(a.previous, b.previous) && same(a.next, b.next) && a.isGroup === b.isGroup);

const same = (a?: Entry, b?: Entry) => a?.key === b?.key && a?.at === b?.at && a?.unsent === b?.unsent && a?.seq === b?.seq;
