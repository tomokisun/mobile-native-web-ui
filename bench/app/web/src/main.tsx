import { mark, startApp } from '@mnwui/react';
import { bundleVersion, screens } from 'virtual:mnwui/screens';

mark('bench.page', { opened: performance.timeOrigin, evaluated: performance.timeOrigin + performance.now() });
void startApp({ screens, bundleVersion });
