import { edit, write } from './edit.mjs';

write('.env', 'VITE_APP_API_URL=http://127.0.0.1:8080\nVITE_APP_ENABLE_API_MOCKING=true\n');
// The routes, apart from the browser router that is made of them.
edit('src/app/router.tsx',
  ['export const createAppRouter = (queryClient: QueryClient) =>\n  createBrowserRouter([', 'export const createAppRoutes = (queryClient: QueryClient) => ['],
  ["import('./routes/not-found').then(convert(queryClient)),\n    },\n  ]);", "import('./routes/not-found').then(convert(queryClient)),\n    },\n  ];\n\nexport const createAppRouter = (queryClient: QueryClient) =>\n  createBrowserRouter(createAppRoutes(queryClient));"]);
write('mobile/web/src/app.tsx', `import { ScreenRouterProvider } from '@mnwui/adapters/react-router';
import { useQueryClient } from '@tanstack/react-query';
import * as React from 'react';

import '../../../src/index.css';
import { AppProvider } from '../../../src/app/provider';
import { createAppRoutes } from '../../../src/app/router';

function Routes() {
  const queryClient = useQueryClient();
  const [routes] = React.useState(() => createAppRoutes(queryClient));
  return <ScreenRouterProvider routes={routes} />;
}

export function MobileApp() {
  return (
    <React.StrictMode>
      <AppProvider>
        <Routes />
      </AppProvider>
    </React.StrictMode>
  );
}
`);
