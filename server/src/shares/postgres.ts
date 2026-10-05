import type { Pool } from 'pg';
import type { DocNode } from './sanitize.js';
import type { ShareRecord, ShareStore } from './store.js';

interface Row {
  token: string;
  title: string;
  content: DocNode;
  manage_key_hash: string;
  created_at: string;
  updated_at: string;
}

export class PostgresShareStore implements ShareStore {
  constructor(private readonly pool: Pool) {}

  async create(r: ShareRecord) {
    await this.pool.query(
      `INSERT INTO shares (token, title, content, manage_key_hash, created_at, updated_at)
       VALUES ($1, $2, $3::jsonb, $4, $5, $6)`,
      [r.token, r.title, JSON.stringify(r.content), r.manageKeyHash, r.createdAt, r.updatedAt],
    );
  }

  async get(token: string): Promise<ShareRecord | undefined> {
    const { rows } = await this.pool.query<Row>('SELECT * FROM shares WHERE token = $1', [token]);
    const row = rows[0];
    return (
      row && {
        token: row.token,
        title: row.title,
        content: row.content,
        manageKeyHash: row.manage_key_hash,
        // bigint columns come back from pg as strings.
        createdAt: Number(row.created_at),
        updatedAt: Number(row.updated_at),
      }
    );
  }

  async update(token: string, changes: { title: string; content: DocNode; updatedAt: number }) {
    const result = await this.pool.query(
      'UPDATE shares SET title = $2, content = $3::jsonb, updated_at = $4 WHERE token = $1',
      [token, changes.title, JSON.stringify(changes.content), changes.updatedAt],
    );
    return result.rowCount === 1;
  }

  async delete(token: string) {
    const result = await this.pool.query('DELETE FROM shares WHERE token = $1', [token]);
    return result.rowCount === 1;
  }
}
