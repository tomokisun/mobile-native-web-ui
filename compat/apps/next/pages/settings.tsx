import { Bentham } from 'next/font/google';
import type { ReactElement } from 'react';
import { config } from '../lib/server';

const bentham = Bentham({ weight: '400', subsets: ['latin'] });

export default function Settings() {
  return <p className={bentham.className}>settings page</p>;
}

Settings.getLayout = (page: ReactElement) => <section aria-label="layout">{page}</section>;

export async function getServerSideProps() {
  return { props: { config } };
}
