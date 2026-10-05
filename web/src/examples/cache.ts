import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Example } from './api';

interface ExamplesDB extends DBSchema {
  examples: { key: string; value: { key: string; examples: Example[]; savedAt: number } };
}

const keyFor = (word: string, meaning: string) => `${word}|${meaning.slice(0, 300)}`;

/** Keeps generated sentences on this device so they work offline and cost nothing the second time. */
export class ExampleCache {
  private constructor(private db: IDBPDatabase<ExamplesDB>) {}

  static async open(name = 'pinyindocs-examples'): Promise<ExampleCache> {
    const db = await openDB<ExamplesDB>(name, 1, {
      upgrade: (db) => void db.createObjectStore('examples', { keyPath: 'key' }),
    });
    return new ExampleCache(db);
  }

  async get(word: string, meaning: string): Promise<Example[] | undefined> {
    return (await this.db.get('examples', keyFor(word, meaning)))?.examples;
  }

  async put(word: string, meaning: string, examples: Example[]): Promise<void> {
    await this.db.put('examples', { key: keyFor(word, meaning), examples, savedAt: Date.now() });
  }

  close() {
    this.db.close();
  }
}

let shared: Promise<ExampleCache> | null = null;

/** One shared cache for the app. Callers must handle a rejection: storage can be blocked. */
export function exampleCache(): Promise<ExampleCache> {
  shared ??= ExampleCache.open();
  shared.catch(() => (shared = null));
  return shared;
}
