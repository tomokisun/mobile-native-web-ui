export interface Item { id: string; name: string; price: number }

const items: Item[] = [
  { id: '1', name: 'コーヒー豆', price: 1800 },
  { id: '2', name: 'マグカップ', price: 2400 },
  { id: '3', name: 'ドリッパー', price: 3200 },
];

export const api = {
  listItems: async (): Promise<Item[]> => items,
  getItem: async (id: string): Promise<Item> => {
    const item = items.find((i) => i.id === id);
    if (!item) throw new Error(`no item ${id}`);
    return item;
  },
};
