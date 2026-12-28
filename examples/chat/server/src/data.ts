import { ME, type Draft, type Message, type Page, type Picture, type Room } from './api.ts';

const MINUTE = 60_000;
const LINES = [
  'おはようございます', '了解です', '確認しました。ありがとうございます!', '明日の打ち合わせは10時からでお願いします',
  '資料を更新したので、時間のあるときに見てもらえますか?', 'いま向かっています', '😂', '👍',
  '昨日の件、原因が分かりました。古い設定が残っていたので消しておきました。念のため、もう一度動かして確かめてもらえると助かります。',
  'https://example.com/docs/release-notes', 'お昼どうしますか', '駅前の新しい店が気になっています', '少し遅れます',
  'テストは全部通りました', 'お疲れさまでした',
];
const SHAPES = [[1200, 900], [900, 1200], [1000, 1000], [1600, 700]] as const;
const PEOPLE = ['伊藤', '佐藤', '鈴木', '高橋', '田中', '渡辺', '山本', '中村', '小林', '加藤', '吉田', '山田'];

interface StoredRoom {
  id: string;
  name: string;
  messages: Message[];
  readTo: number;
}

/** A small random generator, so that every start gives the same conversations. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) & 0x7fffffff;
    return state / 0x7fffffff;
  };
}

const picture = (index: number): Picture => {
  const [width, height] = SHAPES[index % SHAPES.length];
  return { url: `/pictures/${index}`, width, height };
};

function conversation(id: string, name: string, people: string[], count: number, options: { unread?: number; pictures?: boolean; age?: number } = {}): StoredRoom {
  const next = random(count + id.length);
  const messages: Message[] = [];
  let at = Date.now() - (options.age ?? 5) * MINUTE;
  for (let seq = count; seq >= 1; seq--) {
    const speaker = Math.floor(next() * (people.length + 1));
    const line = LINES[Math.floor(next() * LINES.length)];
    messages.push({
      roomId: id, seq, at,
      sender: seq > count - (options.unread ?? 0) ? people[speaker % people.length] : people[speaker] ?? ME,
      ...(options.pictures && next() < 0.5 ? { picture: picture(seq) } : { text: line }),
    });
    at -= next() < 0.7 ? 20_000 : next() * 180 * MINUTE;
  }
  return { id, name, messages: messages.reverse(), readTo: count - (options.unread ?? 0) };
}

export class ChatData {
  private rooms = new Map<string, StoredRoom>();

  constructor() { this.reset(); }

  reset(): void {
    this.rooms = new Map([
      conversation('team', '開発チーム', ['伊藤', '佐藤', '鈴木'], 5000, { unread: 3 }),
      conversation('ito', '伊藤', ['伊藤'], 120, { age: 30 }),
      conversation('sales', '営業部', ['鈴木', '高橋'], 1000, { age: 45 }),
      conversation('family', '家族', ['母'], 3, { age: 90, unread: 1 }),
      conversation('trip', '旅行の写真', ['高橋', '田中'], 60, { age: 200, pictures: true }),
      ...PEOPLE.slice(1).map((name, i) => conversation(`person-${i + 1}`, name, [name], 30 + i, { age: 60 * 24 * (i + 1) })),
    ].map((room) => [room.id, room]));
  }

  list(): Room[] {
    return [...this.rooms.values()]
      .map(({ id, name, messages, readTo }) => ({
        id, name, last: messages.at(-1)!, unread: messages.filter((m) => m.seq > readTo && m.sender !== ME).length,
      }))
      .sort((a, b) => b.last.at - a.last.at);
  }

  has(roomId: string): boolean { return this.rooms.has(roomId); }

  page(roomId: string, { before, after, limit }: { before?: number; after?: number; limit: number }): Page {
    const { messages } = this.rooms.get(roomId)!;
    if (after !== undefined) {
      const newer = messages.filter((m) => m.seq > after);
      return { messages: newer.slice(0, limit), hasMore: newer.length > limit };
    }
    const older = before === undefined ? messages : messages.filter((m) => m.seq < before);
    return { messages: older.slice(-limit), hasMore: older.length > limit };
  }

  /** The stored message, and whether it is new. */
  add(roomId: string, sender: string, { clientId, text, picture }: Partial<Draft>): { message: Message; isNew: boolean } {
    const room = this.rooms.get(roomId)!;
    const known = clientId && room.messages.find((m) => m.clientId === clientId);
    if (known) return { message: known, isNew: false };
    const message: Message = { roomId, seq: room.messages.at(-1)!.seq + 1, sender, at: Date.now(), text, picture, clientId };
    room.messages.push(message);
    if (sender === ME) room.readTo = message.seq;
    return { message, isNew: true };
  }

  read(roomId: string, seq: number): void {
    const room = this.rooms.get(roomId)!;
    room.readTo = Math.max(room.readTo, seq);
  }
}

/** Stands in for the photos other people sent. */
export function drawPicture(index: number): string {
  const [width, height] = SHAPES[index % SHAPES.length];
  const hue = (index * 47) % 360;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
<defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="hsl(${hue} 70% 78%)"/><stop offset="1" stop-color="hsl(${(hue + 50) % 360} 65% 60%)"/></linearGradient></defs>
<rect width="100%" height="100%" fill="url(#g)"/>
<circle cx="${width * 0.72}" cy="${height * 0.3}" r="${height * 0.09}" fill="#fff" opacity=".85"/>
<path d="M0 ${height} L${width * 0.3} ${height * 0.52} L${width * 0.52} ${height * 0.78} L${width * 0.7} ${height * 0.6} L${width} ${height}Z" fill="hsl(${hue} 40% 32%)" opacity=".75"/>
</svg>`;
}
