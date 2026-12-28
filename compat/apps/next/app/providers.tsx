'use client';
import { createContext } from 'react';
export const Unit = createContext('none');
export default function Providers({ children }: any) { return <Unit.Provider value="yen">{children}</Unit.Provider>; }
