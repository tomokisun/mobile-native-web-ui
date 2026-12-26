// The same data is in blindtest/ios/App/Native.swift and blindtest/android/.../Native.kt.
const NAMES = ['マグカップ', 'トートバッグ', 'ノート', 'デスクライト', 'ブランケット'];
const KINDS = ['キッチン', 'ファッション', '文房具', 'インテリア', '寝具'];

export interface Item { id: number; name: string; kind: string; price: string }

export const items: Item[] = Array.from({ length: 30 }, (_, i) => ({
  id: i + 1,
  name: `${NAMES[i % 5]} ${i + 1}`,
  kind: KINDS[i % 5]!,
  price: `${1200 + ((i * 370) % 8000)}円`,
}));
