import { write } from './edit.mjs';

write('.env', 'VITE_APP_API_URL=http://127.0.0.1:8080\nVITE_APP_ENABLE_API_MOCKING=true\n');
