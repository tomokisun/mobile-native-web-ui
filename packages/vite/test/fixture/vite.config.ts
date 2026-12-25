import react from '@vitejs/plugin-react';
import { mnwui } from '@mnwui/vite';
import { defineConfig } from 'vite';

export default defineConfig({ plugins: [react(), mnwui()] });
