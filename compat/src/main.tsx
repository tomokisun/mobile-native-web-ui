import { connectApi } from '@mnwui/adapters/api';
import { startApp } from '@mnwui/react';
import { bundleVersion, screens } from 'virtual:mnwui/screens';
import './app.css';
connectApi({ '/api': 'https://api.example.test/v1' }, { auth: true });
void startApp({ screens, bundleVersion });
