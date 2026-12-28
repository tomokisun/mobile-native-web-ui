// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { withFonts } from '../src/next/font-imports.ts';
import { withoutServerExports } from '../src/next/server-exports.ts';

describe('withFonts', () => {
  it('gives every font of Google a function', () => {
    expect(withFonts("import { Inter, Open_Sans as Sans } from 'next/font/google';\nconst a = Inter();", 'a.tsx'))
      .toBe("import { googleFont as __mnwuiFont0 } from '@mnwui/adapters/next/font'; const Inter = __mnwuiFont0('Inter'); const Sans = __mnwuiFont0('Open_Sans');\nconst a = Inter();");
  });

  it('bundles the files of local fonts, and nothing else with the same keys', () => {
    expect(withFonts("import local from 'next/font/local';\nconst a = local({ src: [{ path: './a.woff2', weight: '400' }], variable: '--a' });\nconst image = { src: './b.png' };", 'a.tsx'))
      .toBe("import local from '@mnwui/adapters/next/font';\nconst a = local({ src: [{ path: new URL(\"./a.woff2\", import.meta.url).href, weight: '400' }], variable: '--a' });\nconst image = { src: './b.png' };");
  });
});

describe('withoutServerExports', () => {
  const lines = (code: string) => withoutServerExports(code, 'pages/a.tsx').split('\n').map((line) => line.trim()).filter(Boolean);

  it('removes the function with the imports that only it uses', () => {
    expect(lines(`import { db } from './db';
import { Item } from './item';
import { format, load } from './both';
import './a.css';
export default function Page() { return <Item>{format()}</Item>; }
export const getServerSideProps = async () => ({ props: { a: await db(load) } });`)).toEqual([
      "import { Item } from './item';", "import { format, load } from './both';", "import './a.css';",
      'export default function Page() { return <Item>{format()}</Item>; }',
    ]);
  });

  it('removes one that comes from another file', () => {
    expect(lines("import { getServerSideProps } from './server';\nexport default () => null;\nexport { getServerSideProps };")).toEqual(['export default () => null;']);
    expect(lines("export default () => null;\nexport { getServerSideProps, other } from './server';")).toEqual(['export default () => null;', "export {                     other } from './server';"]);
  });
});
