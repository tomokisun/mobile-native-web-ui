import { write } from './edit.mjs';

// Not a real project: the screens draw, and nothing is loaded.
write('.env.local', 'NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321\nNEXT_PUBLIC_SUPABASE_ANON_KEY=none\n');
write('mobile/web/src/main.tsx', `import '../../../app/[locale]/globals.css';
import { startApp } from '@mnwui/react';
import { bundleVersion, screens } from 'virtual:mnwui/screens';
import type { ReactNode } from 'react';
import { Toaster } from '../../../components/ui/sonner';
import { Providers } from '../../../components/utility/providers';
import { GlobalState } from '../../../components/utility/global-state';

/** app/[locale]/layout.tsx, without what the server did there. */
function Layout({ children }: { children: ReactNode }) {
  return (
    <Providers attribute="class" defaultTheme="dark">
      <Toaster richColors position="top-center" duration={3000} />
      <div className="bg-background text-foreground flex h-dvh flex-col items-center overflow-x-auto">
        <GlobalState>{children}</GlobalState>
      </div>
    </Providers>
  );
}

void startApp({ screens, bundleVersion, wrapper: Layout });
`);
write('mobile/web/src/screens/home.tsx', `import { nextPage } from '@mnwui/adapters/next/page';
import { defineScreen } from '@mnwui/react';
import Page from '../../../../app/[locale]/page';

export default defineScreen({ route: '/', presentation: 'tab-root', options: { title: 'Chatbot UI' }, component: nextPage(Page) });
`);
