import { startApp } from '@mnwui/react';
import { bundleVersion, screens } from 'virtual:mnwui/screens';
import { note } from './writes.ts';

void startApp({ screens, bundleVersion, writes: [note] });
