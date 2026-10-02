import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { JSONContent } from '@tiptap/react';

export interface StoredDocument {
  id: string;
  title: string;
  /** TipTap / ProseMirror document JSON. */
  content: JSONContent;
  createdAt: number;
  updatedAt: number;
}

interface PinyinDocsDB extends DBSchema {
  documents: {
    key: string;
    value: StoredDocument;
    indexes: { updatedAt: number };
  };
}

const EMPTY_CONTENT: JSONContent = { type: 'doc', content: [{ type: 'paragraph' }] };

export class DocumentStore {
  private constructor(private db: IDBPDatabase<PinyinDocsDB>) {}

  static async open(name = 'pinyindocs'): Promise<DocumentStore> {
    const db = await openDB<PinyinDocsDB>(name, 1, {
      upgrade(db) {
        const store = db.createObjectStore('documents', { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt');
      },
    });
    return new DocumentStore(db);
  }

  /** Newest first. */
  async list(): Promise<StoredDocument[]> {
    return (await this.db.getAllFromIndex('documents', 'updatedAt')).reverse();
  }

  get(id: string): Promise<StoredDocument | undefined> {
    return this.db.get('documents', id);
  }

  async create(title = 'Untitled script', content: JSONContent = EMPTY_CONTENT): Promise<StoredDocument> {
    const now = Date.now();
    const doc: StoredDocument = { id: crypto.randomUUID(), title, content, createdAt: now, updatedAt: now };
    await this.db.put('documents', doc);
    return doc;
  }

  async update(id: string, changes: Partial<Pick<StoredDocument, 'title' | 'content'>>): Promise<StoredDocument> {
    const tx = this.db.transaction('documents', 'readwrite');
    const existing = await tx.store.get(id);
    if (!existing) throw new Error(`Document ${id} does not exist`);
    const updated = { ...existing, ...changes, updatedAt: Math.max(Date.now(), existing.updatedAt + 1) };
    await tx.store.put(updated);
    await tx.done;
    return updated;
  }

  delete(id: string): Promise<void> {
    return this.db.delete('documents', id);
  }

  close() {
    this.db.close();
  }
}
