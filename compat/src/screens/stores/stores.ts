import { shareStore, sharedReducer, sharedStorage } from '@mnwui/adapters/stores';
import { configureStore, createSlice } from '@reduxjs/toolkit';
import { combineReducers } from 'redux';
import { atomWithStorage } from 'jotai/utils';
import { create } from 'zustand';

interface Cart { count: number; user: string | null; add(): void; toggleUser(): void }
export const useCart = create<Cart>((set) => ({
  count: 0, user: null, add: () => set((s) => ({ count: s.count + 1 })), toggleUser: () => set((s) => ({ user: s.user ? null : 'taro' })),
}));
shareStore('cart', useCart, ['count', 'user']);
/** Left alone, to show what the adapter is for. */
export const useAlone = create<{ count: number; add(): void }>((set) => ({ count: 0, add: () => set((s) => ({ count: s.count + 1 })) }));

export const counter = createSlice({ name: 'counter', initialState: { count: 0 }, reducers: { add: (state) => { state.count++; } } });
export const redux = configureStore({ reducer: sharedReducer(combineReducers({ counter: counter.reducer })) });
shareStore('redux', redux, ['counter']);

export const themeAtom = atomWithStorage('theme', 0, sharedStorage<number>(), { getOnInit: true });
