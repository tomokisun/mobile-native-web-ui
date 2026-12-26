import { List, defineScreen, useAppState, useNavigation, useScreenOptions } from '@mnwui/react';
import { Avatar } from '../Avatar.tsx';
import { useConnection } from '../connection.ts';
import { ROOMS, openRooms, refreshRooms } from '../rooms.ts';
import type { Room } from '../server.ts';
import { recentOf } from '../time.ts';

export default defineScreen({
  route: '/',
  presentation: 'tab-root',
  options: { title: 'トーク' },
  preload: true,
  loader: openRooms,
  component: Rooms,
});

function Rooms() {
  const [rooms] = useAppState<Room[]>(ROOMS, []);
  const nav = useNavigation();
  const isOnline = useConnection();
  useScreenOptions({ title: isOnline ? 'トーク' : '接続中…', onRefresh: refreshRooms });
  return (
    <List plain className="rooms">
      {rooms.map((room) => (
        <List.Row
          key={room.id}
          leading={<Avatar name={room.name} />}
          subtitle={room.last.text ?? '写真'}
          detail={<span className="room-detail">{recentOf(room.last.at)}{room.unread > 0 && <b className="badge" aria-label={`未読${room.unread}件`}>{room.unread}</b>}</span>}
          onPress={() => void nav.push(`/rooms/${room.id}`)}
        >
          {room.name}
        </List.Row>
      ))}
    </List>
  );
}
