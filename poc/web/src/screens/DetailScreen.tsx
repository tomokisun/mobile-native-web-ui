import { useNavigation } from '../navigation';
import { screenState } from '../screenState';

export type DetailData = { id: string; title: string; body: string };

/** Simulated API call; `delay` stands in for network latency. */
export function loadDetail(id: string, delay: number): Promise<DetailData> {
  const data = { id, title: `アイテム ${id}`, body: '詳細の本文'.repeat(40) };
  return delay > 0 ? new Promise((r) => setTimeout(() => r(data), delay)) : Promise.resolve(data);
}

export function DetailScreen({ data }: { data: DetailData }) {
  const nav = useNavigation();
  return (
    <div className="detail">
      <h1>{data.title}</h1>
      <input
        aria-label="メモ"
        defaultValue={screenState.input}
        onChange={(e) => (screenState.input = e.target.value)}
      />
      <p className="selectable">{data.body}</p>
      <button onClick={() => nav.push(`/detail/${Number(data.id) + 1}?delay=0`)}>次へ</button>
    </div>
  );
}
