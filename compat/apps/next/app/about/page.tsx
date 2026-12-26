import { cookies } from 'next/headers';
export default async function About() { return <p>{String(await cookies())}</p>; }
