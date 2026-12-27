import { startApp } from '@mnwui/react';
import { bundleVersion, screens } from 'virtual:mnwui/screens';
import { addComment, addReport } from './api';

void startApp({ screens, bundleVersion, writes: [addReport, addComment] });
