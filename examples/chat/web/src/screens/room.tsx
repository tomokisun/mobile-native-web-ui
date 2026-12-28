import { clipboard } from '@mnwui/extras/device';
import {
  Badge, defineScreen, useAppState, useLoaderData, useNative, useNavigation, useRoute, useScreenLifecycle, useScreenOptions, type LoaderArgs,
} from '@mnwui/react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Bubble, entryOf, entryOfUnsent } from '../Bubble.tsx';
import { Composer } from '../Composer.tsx';
import { connection, useConnection } from '../connection.ts';
import { Conversation } from '../conversation.ts';
import { ROOMS, markRead, openRooms } from '../rooms.ts';
import { discard, keep, retry } from '../sending.ts';
import { ME, type Room } from '../server.ts';
import { useLongPress } from '../useLongPress.ts';
import { useScrollToNewest } from '../useScrollToNewest.ts';

const loader = async ({ params }: LoaderArgs) => {
  await openRooms().catch(() => {});
  return { conversation: await Conversation.open(params.id) };
};

export default defineScreen({
  route: '/rooms/:id',
  presentation: 'push',
  options: { tabBarHidden: true },
  preload: true,
  loader,
  component: RoomScreen,
});

function RoomScreen() {
  const { id } = useRoute<{ id: string }>().params;
  const { conversation } = useLoaderData() as { conversation: Conversation };
  const shown = useSyncExternalStore(conversation.subscribe, () => conversation.shown);
  const [rooms] = useAppState<Room[]>(ROOMS, []);
  const [vibrates] = useAppState('vibrates', true);
  const [isInView, setIsInView] = useState(true);
  const list = useRef<HTMLOListElement>(null);
  const native = useNative();
  const nav = useNavigation();
  const isOnline = useConnection(conversation);
  const { isAtEnd, scrollToEnd } = useScrollToNewest(conversation, shown, list);
  const name = rooms.find((room) => room.id === id)?.name ?? '';

  useScreenOptions({ title: isOnline ? name : '接続中…' });
  useScreenLifecycle({
    onAppear: () => setIsInView(true),
    onDisappear: () => setIsInView(false),
    onAppState: (state) => setIsInView(state === 'active'),
  });

  // Only what the person can see counts as read.
  const newest = shown.messages.at(-1)?.seq ?? 0;
  const seen = useRef(newest);
  if (isAtEnd) seen.current = newest;
  useEffect(() => { if (isAtEnd && isInView) void markRead(id, newest); }, [id, isAtEnd, isInView, newest, rooms]);

  const send = async (draft: { text?: string; picture?: { blob: Blob; width: number; height: number } }) => {
    if (vibrates) void native.haptics.impact('light');
    await keep({ roomId: id, ...draft });
    await conversation.readUnsent();
    void connection.sendWaiting();
  };
  const sendPictures = async (source: 'camera' | 'library') => {
    for (const { url, width, height } of await native.pickImage({ source, multiple: source === 'library', maxSize: 1600 })) {
      await send({ picture: { blob: await (await fetch(url)).blob(), width, height } });
    }
  };

  const entries = [...shown.messages.map(entryOf), ...shown.unsent.map(entryOfUnsent)];
  const isGroup = new Set(entries.map((entry) => entry.sender)).size > (entries.some((entry) => entry.sender === ME) ? 2 : 1);

  const openMenu = async (bubble: HTMLElement) => {
    const entry = entries.find(({ key }) => key === bubble.dataset.key);
    if (!entry) return;
    void native.haptics.impact('medium');
    const choice = await native.menu({
      anchor: bubble,
      items: [
        ...(entry.text ? [{ id: 'copy', title: 'コピー', systemIcon: 'doc.on.doc' }] : []),
        ...(entry.unsent?.failed ? [{ id: 'retry', title: '再送', systemIcon: 'arrow.clockwise' }] : []),
        ...(entry.unsent ? [{ id: 'discard', title: '送信をやめる', systemIcon: 'trash', destructive: true }] : []),
      ],
    });
    if (choice === 'copy') await clipboard.write(entry.text!);
    if (choice === 'retry') { await retry(entry.unsent!); void connection.sendWaiting(); }
    if (choice === 'discard') await discard(entry.unsent!);
    if (choice === 'retry' || choice === 'discard') await conversation.readUnsent();
  };
  const longPress = useLongPress('[data-key]', (bubble) => void openMenu(bubble));

  return (
    <main className="room">
      <ol
        ref={list}
        className="entries"
        {...longPress}
        onClick={({ target }) => {
          const pressed = (target as Element).closest<HTMLElement>('button');
          if (!pressed) return;
          if (pressed.classList.contains('state')) return void openMenu(pressed);
          const picture = shown.messages.find((message) => message.picture && entryOf(message).key === pressed.dataset.key)?.picture;
          if (picture) void nav.present(`/picture?url=${encodeURIComponent(picture.url)}`);
        }}
      >
        {entries.map((entry, i) => (
          <Bubble key={entry.key} entry={entry} previous={entries[i - 1]} next={entries[i + 1]} isGroup={isGroup} />
        ))}
      </ol>
      <div className="bottom">
        {!isAtEnd && (
          <button type="button" className="to-end" onClick={scrollToEnd} aria-label="最新のメッセージへ">
            <Badge count={newest - seen.current} label={`新着${newest - seen.current}件`} />
          </button>
        )}
        <Composer roomId={id} onSend={(text) => void send({ text })} onPicture={(source) => void sendPictures(source)} />
      </div>
    </main>
  );
}
