import type { DocNode } from './sanitize.js';

export interface ShareRecord {
  token: string;
  title: string;
  content: DocNode;
  /** SHA-256 of the owner's management key, as hex. The key itself is never stored. */
  manageKeyHash: string;
  createdAt: number;
  updatedAt: number;
}

export interface ShareStore {
  create(record: ShareRecord): Promise<void>;
  get(token: string): Promise<ShareRecord | undefined>;
  /** Returns false when the share does not exist. */
  update(token: string, changes: { title: string; content: DocNode; updatedAt: number }): Promise<boolean>;
  /** Returns false when the share does not exist. */
  delete(token: string): Promise<boolean>;
}

/** For tests and local development. Everything is lost when the server stops. */
export class MemoryShareStore implements ShareStore {
  private records = new Map<string, ShareRecord>();

  async create(record: ShareRecord) {
    if (this.records.has(record.token)) throw new Error('A share with this token already exists.');
    this.records.set(record.token, structuredClone(record));
  }

  async get(token: string) {
    const record = this.records.get(token);
    return record && structuredClone(record);
  }

  async update(token: string, changes: { title: string; content: DocNode; updatedAt: number }) {
    const record = this.records.get(token);
    if (!record) return false;
    this.records.set(token, structuredClone({ ...record, ...changes }));
    return true;
  }

  async delete(token: string) {
    return this.records.delete(token);
  }
}
