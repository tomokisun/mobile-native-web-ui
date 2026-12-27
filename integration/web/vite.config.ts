import { mnwui } from '@mnwui/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), mnwui({
    bundleVersion: '1.0.0',
    tabs: [
      { id: 'home', title: 'ホーム', url: '/', systemIcon: 'house' },
      { id: 'settings', title: '設定', url: '/settings', systemIcon: 'gearshape' },
    ],
    // Test devices are in English, so they get the first one.
    locales: { ja: {}, ar: { ホーム: 'الرئيسية', 設定: 'الإعدادات', 言語: 'اللغة', 追加: 'إضافة' } },
    routes: [{ pattern: '/help/*', presentation: 'external' }],
  })],
});
