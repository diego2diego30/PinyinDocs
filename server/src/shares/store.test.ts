import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '../migrate.js';
import { PostgresShareStore } from './postgres.js';
import { MemoryShareStore, type ShareRecord, type ShareStore } from './store.js';

const content = {
  type: 'doc',
  content: [
    { type: 'paragraph', content: [{ type: 'text', text: '你好，世界 😀', marks: [{ type: 'bold' }] }] },
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'B' }] },
    { type: 'paragraph' },
  ],
};

let counter = 0;
const record = (overrides: Partial<ShareRecord> = {}): ShareRecord => ({
  token: `t${Date.now()}${counter++}`.padEnd(22, 'x'),
  title: '第一课',
  content,
  manageKeyHash: 'a'.repeat(64),
  createdAt: 1_700_000_000_000,
  updatedAt: 1_700_000_000_000,
  ...overrides,
});

function contract(name: string, make: () => Promise<ShareStore> | ShareStore, skip = false) {
  describe.skipIf(skip)(`${name} share store`, () => {
    let store: ShareStore;
    beforeAll(async () => {
      store = await make();
    });

    it('returns what was created, including Chinese text and emoji', async () => {
      const r = record();
      await store.create(r);
      expect(await store.get(r.token)).toEqual(r);
    });

    it('returns undefined for an unknown token', async () => {
      expect(await store.get('does-not-exist-0000000')).toBeUndefined();
    });

    it('refuses a second share with the same token', async () => {
      const r = record();
      await store.create(r);
      await expect(store.create(r)).rejects.toThrow();
    });

    it('updates the title, content and time, and keeps the rest', async () => {
      const r = record();
      await store.create(r);
      const changed = { title: 'Lesson 2', content: { type: 'doc', content: [{ type: 'paragraph' }] }, updatedAt: r.updatedAt + 5 };
      expect(await store.update(r.token, changed)).toBe(true);
      expect(await store.get(r.token)).toEqual({ ...r, ...changed });
    });

    it('reports false when updating or deleting a share that does not exist', async () => {
      expect(await store.update('does-not-exist-0000000', { title: 'x', content, updatedAt: 1 })).toBe(false);
      expect(await store.delete('does-not-exist-0000000')).toBe(false);
    });

    it('deletes a share once', async () => {
      const r = record();
      await store.create(r);
      expect(await store.delete(r.token)).toBe(true);
      expect(await store.get(r.token)).toBeUndefined();
      expect(await store.delete(r.token)).toBe(false);
    });

    it('does not let a stored share change when the caller changes its copy', async () => {
      const r = record();
      await store.create(r);
      r.title = 'changed after saving';
      expect((await store.get(r.token))?.title).toBe('第一课');
    });
  });
}

contract('memory', () => new MemoryShareStore());

// Runs only when TEST_DATABASE_URL points at an empty test database.
const databaseUrl = process.env.TEST_DATABASE_URL;
let pool: pg.Pool;
contract(
  'Postgres',
  async () => {
    pool = new pg.Pool({ connectionString: databaseUrl });
    await migrate(pool);
    return new PostgresShareStore(pool);
  },
  !databaseUrl,
);
afterAll(async () => {
  await pool?.end();
});

describe.skipIf(!databaseUrl)('migrations', () => {
  it('can run again without changes', async () => {
    const p = new pg.Pool({ connectionString: databaseUrl });
    expect(await migrate(p)).toEqual([]);
    await p.end();
  });

  it('runs safely when two servers start at the same time', async () => {
    const p = new pg.Pool({ connectionString: databaseUrl });
    await p.query('DROP TABLE IF EXISTS shares, schema_migrations');
    const results = await Promise.all([migrate(p), migrate(p), migrate(p)]);
    expect(results.flat()).toEqual(['001_shares.sql']);
    await p.end();
  });
});
