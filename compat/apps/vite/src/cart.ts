import { create } from 'zustand';

export const useCart = create<{ count: number; add(): void }>((set) => ({
  count: 0,
  add: () => set((state) => ({ count: state.count + 1 })),
}));
