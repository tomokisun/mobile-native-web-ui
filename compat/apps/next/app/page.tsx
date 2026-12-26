'use client';
import Link from 'next/link';
import { use } from 'react';
import { Unit } from '@/app/providers';
export default function Home() { return <div><p>{`home ${process.env.NEXT_PUBLIC_NAME}`}</p><p>{`unit ${use(Unit)}`}</p><Link href="/items/8?tab=x">item</Link><Link href="/settings">settings</Link></div>; }
