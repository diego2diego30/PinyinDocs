import { defineConfig } from '@playwright/test';

const env = { ...process.env } as Record<string, string>;

export default defineConfig({
  testDir: 'e2e',
  webServer: [
    {
      command: 'npm run build && npm run preview -- --port 4173 --strictPort',
      url: 'http://localhost:4173',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      // The real server, with shared links kept in memory. Example sentences are mocked in the tests.
      command: 'npx tsx src/index.ts',
      cwd: '../server',
      url: 'http://localhost:8787/api/health',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: { ...env, PORT: '8787', DATABASE_URL: '', SHARES_PER_HOUR: '10000' },
    },
  ],
  use: {
    baseURL: 'http://localhost:4173',
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  },
});
