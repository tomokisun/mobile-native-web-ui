import type { ReactElement } from 'react';
import { config } from '../lib/server';

export default function Settings() {
  return <p>settings page</p>;
}

Settings.getLayout = (page: ReactElement) => <section aria-label="layout">{page}</section>;

export async function getServerSideProps() {
  return { props: { config } };
}
