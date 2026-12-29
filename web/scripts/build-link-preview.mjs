// Makes public/link-preview.png from link-preview.html. Run it by hand after a change:
//   node scripts/build-link-preview.mjs
import { chromium } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.goto(new URL('link-preview.html', import.meta.url).href);
await page.screenshot({ path: fileURLToPath(new URL('../public/link-preview.png', import.meta.url)) });
await browser.close();
