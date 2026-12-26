import { defineScreen } from '@mnwui/react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useRouter as usePagesRouter } from 'next/router';

const Lazy = dynamic(() => import('../../next-app/lazy.tsx'), { loading: () => <p>loading</p>, ssr: false });
export default defineScreen({ route: '/next/:id', component: Page });

function Page() {
  const router = useRouter();
  const pages = usePagesRouter();
  return <div>
    <p>id {String(useParams().id)} path {usePathname()} tab {useSearchParams().get('tab') ?? 'none'}</p>
    <p>pages {pages.pathname} {String(pages.query.id)} {String(pages.query.tab ?? 'none')}</p><p>{process.env.NEXT_PUBLIC_GREETING}</p>
    <Link href={{ pathname: '/next/[id]', query: { id: '2', tab: 'x' } }}>link</Link>
    <button onClick={() => router.push('?tab=two')}>tab two</button><button onClick={() => router.back()}>back</button>
    <Image src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="pixel" width={10} height={10} /><Lazy /></div>;
}
