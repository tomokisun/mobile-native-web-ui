import { write } from './edit.mjs';

// Not a real project: the screens draw, and nothing is loaded.
write('.env.local', 'NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321\nNEXT_PUBLIC_SUPABASE_ANON_KEY=none\n');
// The middleware of the app sends `/` to a locale.
write('mobile/web/src/screens/home.tsx', `import { nextPage } from '@mnwui/adapters/next/page';
import { defineScreen } from '@mnwui/react';
import Page from '../../../../app/[locale]/page';

export default defineScreen({ route: '/', presentation: 'tab-root', options: { title: 'Chatbot UI' }, component: nextPage(Page) });
`);
