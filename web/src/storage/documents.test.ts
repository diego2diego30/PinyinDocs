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

describe('DocumentStore.update with missing fields', () => {
  it('keeps the saved title when only the content is given', async () => {
    const doc = await store.create('第一课');
    const content = { type: 'doc', content: [{ type: 'paragraph' }] };
    const updated = await store.update(doc.id, { title: undefined, content });
    expect(updated.title).toBe('第一课');
    expect((await store.get(doc.id))?.title).toBe('第一课');
  });

  it('keeps the saved content when only the title is given', async () => {
    const doc = await store.create('A');
    const updated = await store.update(doc.id, { title: 'B', content: undefined });
    expect(updated.content).toEqual(doc.content);
  });
});

describe('DocumentStore sharing record', () => {
  const share = { token: 'a'.repeat(22), manageKey: 'k'.repeat(43), version: 1 };

  it('saves and removes the share record', async () => {
    const doc = await store.create('A');
    expect((await store.update(doc.id, { share })).share).toEqual(share);
    expect((await store.get(doc.id))?.share).toEqual(share);
    const cleared = await store.update(doc.id, { share: null });
    expect(cleared.share).toBeUndefined();
    expect((await store.get(doc.id))?.share).toBeUndefined();
  });

  it('keeps the share record when the content changes', async () => {
    const doc = await store.create('A');
    await store.update(doc.id, { share });
    const edited = await store.update(doc.id, { title: 'B' });
    expect(edited.share).toEqual(share);
  });

  it('does not count a share change as an edit', async () => {
    const doc = await store.create('A');
    const shared = await store.update(doc.id, { share });
    expect(shared.updatedAt).toBe(doc.updatedAt);
  });
});

describe('newId on a page without crypto.randomUUID', () => {
  it('makes valid, different version 4 ids', async () => {
    const { newId } = await import('./documents');
    const real = crypto.randomUUID;
    Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true });
    try {
      const ids = Array.from({ length: 50 }, () => newId());
      for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      expect(new Set(ids).size).toBe(50);
    } finally {
      Object.defineProperty(crypto, 'randomUUID', { value: real, configurable: true });
    }
  });

  it('can still create documents', async () => {
    const real = crypto.randomUUID;
    Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true });
    try {
      const doc = await store.create('A');
      expect(await store.get(doc.id)).toBeDefined();
    } finally {
      Object.defineProperty(crypto, 'randomUUID', { value: real, configurable: true });
    }
  });
});
