import { startApp } from '@mnwui/react';
import { bundleVersion, screens } from 'virtual:mnwui/screens';
import './app.css';

void startApp({ screens, bundleVersion, browser: () => import('@mnwui/extras/browser') });
