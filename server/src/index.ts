import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { createApp } from './app.js';
import { ClaudeExampleGenerator } from './examples.js';
import { migrate } from './migrate.js';
import { PostgresShareStore } from './shares/postgres.js';
import { MemoryShareStore, type ShareStore } from './shares/store.js';

if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
  console.warn(
    'ANTHROPIC_API_KEY is not set. Example sentences will fail until the server has Anthropic credentials.',
  );
}

let store: ShareStore;
if (process.env.DATABASE_URL) {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const applied = await migrate(pool);
  if (applied.length) console.log(`Applied database migrations: ${applied.join(', ')}`);
  store = new PostgresShareStore(pool);
} else if (process.env.NODE_ENV === 'production') {
  console.error('DATABASE_URL is not set. Shared links need a database, or they would be lost when the server restarts.');
  process.exit(1);
} else {
  console.warn('DATABASE_URL is not set. Shared links are kept in memory and are lost when the server stops.');
  store = new MemoryShareStore();
}

// The built web app sits next to the server, in web/dist, both in the repository and in the Docker image.
const staticDir = process.env.STATIC_DIR ?? fileURLToPath(new URL('../../web/dist', import.meta.url));
const serveSite = existsSync(`${staticDir}/index.html`);
if (!serveSite) console.warn(`No web app found in ${staticDir}. The server answers API requests only. Run "npm run build" first.`);

const port = Number(process.env.PORT ?? 8787);
createApp({
  generator: new ClaudeExampleGenerator(),
  staticDir: serveSite ? staticDir : undefined,
  shares: {
    store,
    createPerHour: Number(process.env.SHARES_PER_HOUR ?? 10),
  },
  perMinute: Number(process.env.EXAMPLES_PER_MINUTE ?? 20),
  perDay: Number(process.env.EXAMPLES_PER_DAY ?? 1000),
}).listen(port, () => console.log(`PinyinDocs server listening on http://localhost:${port}`));
