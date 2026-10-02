import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DocumentStore } from './documents';

let store: DocumentStore;
let dbName = 0;

beforeEach(async () => {
  store = await DocumentStore.open(`test-${dbName++}`);
});

afterEach(() => store.close());

describe('DocumentStore', () => {
  it('creates, reads, updates and deletes a document', async () => {
    const doc = await store.create('第一课');
    expect(await store.get(doc.id)).toEqual(doc);

    const content = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '你好' }] }] };
    const updated = await store.update(doc.id, { content });
    expect(updated.content).toEqual(content);
    expect(updated.title).toBe('第一课');
    expect(updated.updatedAt).toBeGreaterThan(doc.updatedAt);

    await store.delete(doc.id);
    expect(await store.get(doc.id)).toBeUndefined();
  });

  it('lists the most recently edited document first', async () => {
    const a = await store.create('A');
    const b = await store.create('B');
    await store.update(a.id, { title: 'A2' });
    expect((await store.list()).map((d) => d.id)).toEqual([a.id, b.id]);
  });

  it('refuses to update a document that does not exist', async () => {
    await expect(store.update('missing', { title: 'x' })).rejects.toThrow(/does not exist/);
  });
});
