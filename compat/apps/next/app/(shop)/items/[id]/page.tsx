'use client';
import { use } from 'react';
import { useSearchParams } from 'next/navigation';
export default function Item({ params }: { params: Promise<{ id: string }> }) { const { id } = use(params); return <p>{`item ${id} ${useSearchParams().get('tab')}`}</p>; }
