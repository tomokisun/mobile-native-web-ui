'use client';
import Link from 'next/link';
export default function Home() { return <div><p>{`home ${process.env.NEXT_PUBLIC_NAME}`}</p><Link href="/items/8?tab=x">item</Link></div>; }
