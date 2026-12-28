import { startApp } from '@mnwui/react';
import { bundleVersion, screens } from 'virtual:mnwui/screens';
import { addComment, addReport } from './api';

void startApp({ screens, bundleVersion, writes: [addReport, addComment],
  browserAccessToken: import.meta.env.DEV ? () => ({ token: import.meta.env.VITE_DEV_TOKEN }) : undefined });
