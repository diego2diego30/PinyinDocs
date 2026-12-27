import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const api = { '/api': 'http://localhost:8787' };

export default defineConfig({
  // GitHub Pages serves the site from a folder, such as /pinyindocs-site/.
  base: process.env.BASE_PATH || '/',
  server: { proxy: api },
  preview: { proxy: api },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'dict/LICENSE.txt'],
      manifest: {
        name: 'PinyinDocs',
        short_name: 'PinyinDocs',
        description: 'Write Chinese and see pinyin, tones and meanings for any highlighted text.',
        theme_color: '#b3261e',
        background_color: '#ffffff',
        display: 'standalone',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: {
        // The dictionary is precached so lookups work offline after the first visit.
        globPatterns: ['**/*.{js,css,html,svg,txt}'],
        maximumFileSizeToCacheInBytes: 16 * 1024 * 1024,
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
});
