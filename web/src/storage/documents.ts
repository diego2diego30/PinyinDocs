import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { JSONContent } from '@tiptap/react';
import type { Language } from '../language';

/** Kept only on the device that made the link. The management key lets its owner update or stop the link. */
export interface ShareInfo {
  token: string;
  manageKey: string;
  /** The document's `updatedAt` at the time it was last published. A later `updatedAt` means unshared changes. */
  version: number;
}

export interface StoredDocument {
  id: string;
  title: string;
  /** TipTap / ProseMirror document JSON. */
  content: JSONContent;
  createdAt: number;
  /** Time of the last change to the title or content. Sharing a document does not change it. */
  updatedAt: number;
  share?: ShareInfo;
  /** Scripts from before there were languages have none. They are Chinese. */
  language?: Language;
}

interface PinyinDocsDB extends DBSchema {
  documents: {
    key: string;
    value: StoredDocument;
    indexes: { updatedAt: number };
  };
}

/**
 * crypto.randomUUID exists only on HTTPS and localhost. A phone that opens the site at a computer's
 * Wi-Fi address uses plain HTTP, where only getRandomValues is available.
 */
export function newId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const EMPTY_CONTENT: JSONContent = { type: 'doc', content: [{ type: 'paragraph' }] };

export class DocumentStore {
  private lastStamp = 0;

  private constructor(private db: IDBPDatabase<PinyinDocsDB>) {}

  /** Strictly increasing, so two writes in the same millisecond still sort in the order they happened. */
  private stamp(): number {
    this.lastStamp = Math.max(Date.now(), this.lastStamp + 1);
    return this.lastStamp;
  }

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

  async create(
    title = 'Untitled script',
    content: JSONContent = EMPTY_CONTENT,
    language: Language = 'zh',
  ): Promise<StoredDocument> {
    const now = this.stamp();
    const doc: StoredDocument = { id: newId(), title, content, language, createdAt: now, updatedAt: now };
    await this.db.put('documents', doc);
    return doc;
  }

  /** Fields that are `undefined` are left as they are. Pass `share: null` to remove the link. */
  async update(
    id: string,
    changes: { title?: string; content?: JSONContent; share?: ShareInfo | null; language?: Language },
  ): Promise<StoredDocument> {
    const tx = this.db.transaction('documents', 'readwrite');
    const existing = await tx.store.get(id);
    if (!existing) throw new Error(`Document ${id} does not exist`);
    const updated: StoredDocument = { ...existing };
    if (changes.title !== undefined) updated.title = changes.title;
    if (changes.content !== undefined) updated.content = changes.content;
    if (changes.title !== undefined || changes.content !== undefined) {
      updated.updatedAt = Math.max(this.stamp(), existing.updatedAt + 1);
    }
    if (changes.language !== undefined) updated.language = changes.language;
    if (changes.share === null) delete updated.share;
    else if (changes.share) updated.share = changes.share;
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
