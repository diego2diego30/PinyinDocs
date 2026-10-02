import { createHash } from 'node:crypto';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import type { Example } from '../examples.js';
import { MemoryShareStore } from './store.js';

const content = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '你好' }] }] };
const other = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '谢谢' }] }] };
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

function setup(options: { createPerHour?: number; writesPerMinute?: number; readsPerMinute?: number; now?: () => number } = {}) {
  const store = new MemoryShareStore();
  const examples: Example[] = [{ hanzi: '我是学生。', english: 'I am a student.' }];
  const app = createApp({ generator: { generate: async () => examples }, shares: { store, ...options } });
  const create = (body: unknown = { title: '第一课', content }) => request(app).post('/api/shares').send(body as object);
  return { app, store, create };
}

async function created(s = setup(), body?: unknown) {
  const res = await s.create(body);
  expect(res.status).toBe(201);
  return { ...s, token: res.body.token as string, key: res.body.manageKey as string };
}

const auth = (key: string) => ({ Authorization: `Bearer ${key}` });

afterEach(() => vi.restoreAllMocks());

describe('creating a share', () => {
  it('returns an unguessable token and a management key', async () => {
    const res = await setup().create();
    expect(res.status).toBe(201);
    expect(res.body.token).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(res.body.manageKey).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(typeof res.body.updatedAt).toBe('number');
  });

  it('gives each share its own token and key', async () => {
    const s = setup();
    const [a, b] = [await s.create(), await s.create()];
    expect(a.body.token).not.toBe(b.body.token);
    expect(a.body.manageKey).not.toBe(b.body.manageKey);
  });

  it('stores only a hash of the key', async () => {
    const { store, token, key } = await created();
    const record = await store.get(token);
    expect(record?.manageKeyHash).toBe(sha256(key));
    expect(JSON.stringify(record)).not.toContain(key);
  });

  it('cleans the title and the content before saving', async () => {
    const dirty = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: '点', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] }] }],
    };
    const { app, token } = await created(setup(), { title: '  标题\n  ', content: dirty });
    const res = await request(app).get(`/api/shares/${token}`);
    expect(res.body.title).toBe('标题');
    expect(res.body.content.content[0].content).toEqual([{ type: 'text', text: '点' }]);
  });

  it('rejects a request with no body', async () => {
    const res = await request(setup().app).post('/api/shares');
    expect(res.status).toBe(400);
  });

  it.each([
    ['no title', { content }],
    ['no content', { title: 'x' }],
    ['a title that is not text', { title: 5, content }],
    ['a very long title', { title: 'x'.repeat(1001), content }],
  ])('rejects %s', async (_name, body) => {
    const res = await setup().create(body);
    expect(res.status).toBe(400);
  });

  it('rejects content the editor cannot produce', async () => {
    const res = await setup().create({ title: 'x', content: { type: 'doc', content: [{ type: 'image', attrs: { src: 'x' } }] } });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/cannot be shared/);
  });

  it('rejects a body that is not valid JSON', async () => {
    const res = await request(setup().app).post('/api/shares').set('content-type', 'application/json').send('{"title":');
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/not valid JSON/);
  });

  it('rejects a body that is far too large', async () => {
    const res = await setup().create({ title: 'x', content, padding: 'x'.repeat(600_000) });
    expect(res.status).toBe(413);
    expect(res.body.error).toMatch(/too large/);
  });

  it('rejects a document that is too large once cleaned', async () => {
    const paragraphs = Array.from({ length: 6000 }, () => ({ type: 'paragraph', content: [{ type: 'text', text: 'x' }] }));
    const res = await setup().create({ title: 'x', content: { type: 'doc', content: paragraphs } });
    expect(res.status).toBe(413);
  });

  it('limits how many links one client can create', async () => {
    const s = setup({ createPerHour: 2 });
    expect((await s.create()).status).toBe(201);
    expect((await s.create()).status).toBe(201);
    const blocked = await s.create();
    expect(blocked.status).toBe(429);
    expect(blocked.headers['retry-after']).toBe('60');
  });

  it('allows more links after the hour passes', async () => {
    let time = 1_000;
    const s = setup({ createPerHour: 1, now: () => time });
    expect((await s.create()).status).toBe(201);
    expect((await s.create()).status).toBe(429);
    time += 61 * 60_000;
    expect((await s.create()).status).toBe(201);
  });
});

describe('viewing a share', () => {
  it('returns the title and content without any secret', async () => {
    const { app, token, key } = await created();
    const res = await request(app).get(`/api/shares/${token}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ title: '第一课', content, updatedAt: expect.any(Number) });
    expect(JSON.stringify(res.body)).not.toContain(key);
    expect(JSON.stringify(res.body)).not.toContain(sha256(key));
  });

  it('asks browsers and search engines not to keep it', async () => {
    const { app, token } = await created();
    const res = await request(app).get(`/api/shares/${token}`);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['x-robots-tag']).toBe('noindex, nofollow');
  });

  it('answers 404 for a token that does not exist', async () => {
    const res = await request(setup().app).get('/api/shares/' + 'a'.repeat(22));
    expect(res.status).toBe(404);
  });

  it.each(['short', 'a'.repeat(23), 'a'.repeat(21) + '!', '..%2f..%2fetc', 'a'.repeat(21) + '%00'])('answers 404 for the malformed token %j without asking the store', async (token) => {
    const s = setup();
    const get = vi.spyOn(s.store, 'get');
    const res = await request(s.app).get(`/api/shares/${token}`);
    expect(res.status).toBe(404);
    expect(get).not.toHaveBeenCalled();
  });

  it('limits how often one client can view', async () => {
    const { app, token } = await created(setup({ readsPerMinute: 2 }));
    expect((await request(app).get(`/api/shares/${token}`)).status).toBe(200);
    expect((await request(app).get(`/api/shares/${token}`)).status).toBe(200);
    expect((await request(app).get(`/api/shares/${token}`)).status).toBe(429);
  });
});

describe('updating a share', () => {
  it('replaces the title and content with the right key', async () => {
    const { app, token, key } = await created();
    const before = (await request(app).get(`/api/shares/${token}`)).body.updatedAt;
    const res = await request(app).put(`/api/shares/${token}`).set(auth(key)).send({ title: '第二课', content: other });
    expect(res.status).toBe(200);
    expect(res.body.updatedAt).toBeGreaterThan(before);
    const after = await request(app).get(`/api/shares/${token}`);
    expect(after.body).toEqual({ title: '第二课', content: other, updatedAt: res.body.updatedAt });
  });

  it.each([
    ['no key', undefined],
    ['a wrong key', 'Bearer ' + 'x'.repeat(43)],
    ['a key in the wrong form', 'Basic abc'],
    ['an empty key', 'Bearer '],
  ])('refuses %s and changes nothing', async (_name, header) => {
    const { app, token } = await created();
    const req = request(app).put(`/api/shares/${token}`);
    if (header) req.set('Authorization', header);
    const res = await req.send({ title: 'hacked', content: other });
    expect(res.status).toBe(403);
    expect((await request(app).get(`/api/shares/${token}`)).body.title).toBe('第一课');
  });

  it('refuses the key of a different share', async () => {
    const s = setup();
    const a = await created(s);
    const b = await created(s);
    const res = await request(s.app).put(`/api/shares/${a.token}`).set(auth(b.key)).send({ title: 'x', content: other });
    expect(res.status).toBe(403);
  });

  it('answers 404 for a share that does not exist', async () => {
    const res = await request(setup().app).put('/api/shares/' + 'a'.repeat(22)).set(auth('x'.repeat(43))).send({ title: 'x', content });
    expect(res.status).toBe(404);
  });

  it('checks the key before it reads the new content', async () => {
    const { app, token } = await created();
    const res = await request(app).put(`/api/shares/${token}`).set(auth('x'.repeat(43))).send({ title: 'x', content: { type: 'bad' } });
    expect(res.status).toBe(403);
  });

  it('cleans new content in the same way as new shares', async () => {
    const { app, token, key } = await created();
    const res = await request(app).put(`/api/shares/${token}`).set(auth(key)).send({ title: 'x', content: { type: 'doc', content: [{ type: 'script' }] } });
    expect(res.status).toBe(400);
  });

  it('limits how often one client can write', async () => {
    const { app, token, key } = await created(setup({ writesPerMinute: 1 }));
    expect((await request(app).put(`/api/shares/${token}`).set(auth(key)).send({ title: 'a', content })).status).toBe(200);
    expect((await request(app).put(`/api/shares/${token}`).set(auth(key)).send({ title: 'b', content })).status).toBe(429);
  });
});

describe('stopping a share', () => {
  it('removes the share with the right key', async () => {
    const { app, token, key } = await created();
    expect((await request(app).delete(`/api/shares/${token}`).set(auth(key))).status).toBe(204);
    expect((await request(app).get(`/api/shares/${token}`)).status).toBe(404);
    expect((await request(app).put(`/api/shares/${token}`).set(auth(key)).send({ title: 'x', content })).status).toBe(404);
  });

  it('refuses a wrong key and keeps the share', async () => {
    const { app, token } = await created();
    expect((await request(app).delete(`/api/shares/${token}`).set(auth('x'.repeat(43)))).status).toBe(403);
    expect((await request(app).delete(`/api/shares/${token}`)).status).toBe(403);
    expect((await request(app).get(`/api/shares/${token}`)).status).toBe(200);
  });

  it('answers 404 when it is already stopped', async () => {
    const { app, token, key } = await created();
    await request(app).delete(`/api/shares/${token}`).set(auth(key));
    expect((await request(app).delete(`/api/shares/${token}`).set(auth(key))).status).toBe(404);
  });
});

describe('server errors', () => {
  it('answers 500 in JSON without details when the store fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const s = setup();
    vi.spyOn(s.store, 'create').mockRejectedValue(new Error('connection to db-internal-host:5432 refused'));
    const res = await s.create();
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain('db-internal-host');
  });
});

describe('with sharing switched off', () => {
  it('has no share routes', async () => {
    const app = createApp({ generator: { generate: async () => [] } });
    expect((await request(app).post('/api/shares').send({ title: 'x', content })).status).toBe(404);
  });
});

describe('the example sentence route next to shares', () => {
  it('still limits its own body to a few kilobytes', async () => {
    const { app } = setup();
    const res = await request(app).post('/api/examples').send({ word: '是', meaning: 'x'.repeat(10_000) });
    expect(res.status).toBe(413);
    expect(res.body.error).toMatch(/too large/);
  });

  it('still works', async () => {
    const { app } = setup();
    const res = await request(app).post('/api/examples').send({ word: '是' });
    expect(res.status).toBe(200);
  });
});
