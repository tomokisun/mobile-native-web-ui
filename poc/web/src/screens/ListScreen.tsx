import { useNavigation } from '../navigation';

export function ListScreen({ n }: { n: number }) {
  const nav = useNavigation();
  return (
    <ul className="list">
      {Array.from({ length: n }, (_, i) => (
        <li key={i} className="row" role="button" onClick={() => nav.push(`/detail/${i}?delay=0`)}>
          アイテム {i}
        </li>
      ))}
    </ul>
  );
}
