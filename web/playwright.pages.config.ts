import { defineConfig } from '@playwright/test';

// Tests the GitHub Pages build: in a folder, with no server.
export default defineConfig({
  testDir: 'e2e-pages',
  webServer: {
    command: 'npm run build:pages && npm run preview -- --outDir dist-pages --port 4174 --strictPort',
    url: 'http://localhost:4174/pinyindocs-site/',
    reuseExistingServer: false,
    timeout: 120_000,
    env: { BASE_PATH: '/pinyindocs-site/' },
  },
  use: {
    baseURL: 'http://localhost:4174/pinyindocs-site/',
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  },
});
