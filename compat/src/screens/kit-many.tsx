import { Avatar, defineScreen, List, useNavigation, useScreenState, VirtualRows } from '@mnwui/react';
import { useState } from 'react';

export default defineScreen({ route: '/kit-many', options: { title: 'Many' }, component: Many });

interface Item { id: number; text: string }
const make = (from: number, count: number): Item[] => Array.from({ length: count }, (_, i) => ({ id: from + i, text: '本文'.repeat(Math.abs((from + i) * 7) % 45) }));

function Many() {
  const nav = useNavigation();
  const [length, setLength] = useScreenState('length', 5000);
  const [items, setItems] = useState(() => make(0, length));
  const [tall, setTall] = useState<number>();
  const more = () => { if (length < 6000) { setLength(length + 500); setItems((now) => [...now, ...make(length, 500)]); } };
  return (
    <List>
      <List.Row onPress={() => setItems((now) => [...make(-10, 10), ...now])}>先頭に10件足す</List.Row>
      <List.Section header={`${items.length}件`} footer="これで全部です">
        <VirtualRows items={items} keyOf={(item) => item.id} onEndReached={more}>
          {({ id, text }) => (
            <List.Row
              leading={<Avatar name={String(id)} />}
              subtitle={text}
              detail={tall === id ? <span style={{ display: 'block', height: 300 }}>高い</span> : undefined}
              onPress={() => (id % 10 === 3 ? setTall(id) : void nav.push(`/plain/${id}`))}
              actions={[{ title: '削除', destructive: true, onPress: () => setItems((now) => now.filter((i) => i.id !== id)) }]}
            >
              {`項目 ${id}`}
            </List.Row>
          )}
        </VirtualRows>
      </List.Section>
    </List>
  );
}
