import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const api = { '/api': 'http://localhost:8787' };

// A new dictionary gets a new address, so the copy on a device is replaced only when the file changes.
function versionOf(file: string): string {
  const path = new URL(`public/dict/${file}`, import.meta.url);
  return existsSync(path) ? createHash('sha256').update(readFileSync(path)).digest('hex').slice(0, 12) : 'none';
}

const base = process.env.BASE_PATH || '/';
const description = 'Write Chinese, Italian or French and see the pronunciation and meanings for any highlighted text.';

/**
 * The title and the picture that iMessage and other apps show for a link to the site.
 * These apps need the full address of the picture, so set SITE_URL for a build that goes live.
 * There is no og:url: a shared script has the same page, and its link must not become the home page.
 */
const linkPreview: Plugin = {
  name: 'link-preview',
  transformIndexHtml: () => {
    const image = process.env.SITE_URL ? new URL('link-preview.png', process.env.SITE_URL).href : `${base}link-preview.png`;
    const tags = {
      'og:type': 'website',
      'og:site_name': 'PinyinDocs',
      'og:title': 'PinyinDocs: highlight a word, see how to say it',
      'og:description': description,
      'og:image': image,
      'og:image:width': '1200',
      'og:image:height': '630',
      'og:image:alt': 'The word 中文 is highlighted. A card shows its pinyin, zhōng wén, and its meaning, Chinese language.',
    };
    return [
      { tag: 'meta', attrs: { name: 'description', content: description } },
      { tag: 'meta', attrs: { name: 'twitter:card', content: 'summary_large_image' } },
      ...Object.entries(tags).map(([property, content]) => ({ tag: 'meta', attrs: { property, content } })),
    ];
  },
};

export default defineConfig({
  define: {
    __DICTIONARY_VERSIONS__: JSON.stringify({
      zh: versionOf('cedict.txt'),
      it: versionOf('italian.txt'),
      fr: versionOf('french.txt'),
    }),
  },
  // GitHub Pages serves the site from a folder, such as /pinyindocs-site/.
  base,
  server: { proxy: api },
  preview: { proxy: api },
  plugins: [
    react(),
    linkPreview,
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'dict/LICENSE.txt', 'dict/LICENSE-italian.txt', 'dict/LICENSE-french.txt'],
      manifest: {
        name: 'PinyinDocs',
        short_name: 'PinyinDocs',
        description,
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
