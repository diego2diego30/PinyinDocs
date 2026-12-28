import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const api = { '/api': 'http://localhost:8787' };

// A new dictionary gets a new address, so the copy on a device is replaced only when the file changes.
function versionOf(file: string): string {
  const path = new URL(`public/dict/${file}`, import.meta.url);
  return existsSync(path) ? createHash('sha256').update(readFileSync(path)).digest('hex').slice(0, 12) : 'none';
}

export default defineConfig({
  define: {
    __DICTIONARY_VERSIONS__: JSON.stringify({
      zh: versionOf('cedict.txt'),
      it: versionOf('italian.txt'),
      fr: versionOf('french.txt'),
    }),
  },
  // GitHub Pages serves the site from a folder, such as /pinyindocs-site/.
  base: process.env.BASE_PATH || '/',
  server: { proxy: api },
  preview: { proxy: api },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'dict/LICENSE.txt', 'dict/LICENSE-italian.txt', 'dict/LICENSE-french.txt'],
      manifest: {
        name: 'PinyinDocs',
        short_name: 'PinyinDocs',
        description: 'Write Chinese, Italian or French and see the pronunciation and meanings for any highlighted text.',
        theme_color: '#b3261e',
        background_color: '#ffffff',
        display: 'standalone',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: {
        // The app keeps the dictionary itself (src/dictionary/download.ts). Here it would download a second time.
        globPatterns: ['**/*.{js,css,html,svg}'],
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
});
