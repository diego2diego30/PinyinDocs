import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { MemoryShareStore } from './shares/store.js';

const INDEX = '<!doctype html><title>PinyinDocs</title><div id="root"></div>';
const TOKEN = 'Ab-_Cd0123456789AbCdEf';

let dir: string;
let app: ReturnType<typeof createApp>;

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'pinyindocs-site-'));
  mkdirSync(path.join(dir, 'assets'));
  mkdirSync(path.join(dir, 'dict'));
  writeFileSync(path.join(dir, 'index.html'), INDEX);
  writeFileSync(path.join(dir, 'sw.js'), 'self.addEventListener("fetch",()=>{})');
  writeFileSync(path.join(dir, 'icon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  writeFileSync(path.join(dir, 'assets', 'index-abc123.js'), 'console.log("app")');
  writeFileSync(path.join(dir, 'dict', 'cedict.txt'), '你好\t你好\tni3 hao3\thello\n'.repeat(500));
  app = createApp({
    generator: { generate: async () => [] },
    shares: { store: new MemoryShareStore() },
    staticDir: dir,
  });
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('serving the web app', () => {
  it('serves the start page and asks browsers to check for a new version each time', async () => {
    const res = await request(app).get('/');
    expect(res.status).toBe(200);
    expect(res.text).toBe(INDEX);
    expect(res.headers['cache-control']).toBe('no-cache');
  });

  it('answers a HEAD request', async () => {
    expect((await request(app).head('/')).status).toBe(200);
  });

  it.each([`/s/${TOKEN}`, `/s/${TOKEN}/`, '/some/page/that/is/not/a/file'])('serves the web app for the page address %s', async (url) => {
    const res = await request(app).get(url);
    expect(res.status).toBe(200);
    expect(res.text).toBe(INDEX);
    expect(res.headers['cache-control']).toBe('no-cache');
  });

  it('lets browsers keep files with a hash in the name for a year', async () => {
    const res = await request(app).get('/assets/index-abc123.js');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable');
  });

  it('never lets browsers keep the service worker, so updates arrive', async () => {
    const res = await request(app).get('/sw.js');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-cache');
  });

  it('lets browsers check other files with a validator and answers 304 when nothing changed', async () => {
    const first = await request(app).get('/icon.svg');
    expect(first.status).toBe(200);
    expect(first.headers.etag).toBeTruthy();
    const again = await request(app).get('/icon.svg').set('If-None-Match', first.headers.etag);
    expect(again.status).toBe(304);
  });

  it.each(['/missing.js', '/assets/missing-0000.js', '/dict/missing.txt', '/favicon.ico'])('answers 404 for the missing file %s, not the web page', async (url) => {
    const res = await request(app).get(url);
    expect(res.status).toBe(404);
    expect(res.text).not.toContain('PinyinDocs');
  });

  it('compresses large text files', async () => {
    const res = await request(app).get('/dict/cedict.txt').set('Accept-Encoding', 'gzip');
    expect(res.status).toBe(200);
    expect(res.headers['content-encoding']).toBe('gzip');
  });

  it('does not serve files from outside the folder', async () => {
    for (const url of ['/%2e%2e/%2e%2e/etc/passwd', '/..%2f..%2fetc%2fpasswd', '/assets/..%2f..%2f..%2fetc%2fpasswd']) {
      const res = await request(app).get(url);
      expect(res.text).not.toContain('root:');
    }
  });

  it('does not answer a POST to a page address with the web app', async () => {
    const res = await request(app).post(`/s/${TOKEN}`).send({});
    expect(res.status).toBe(404);
    expect(res.text).not.toContain('PinyinDocs');
  });
});

describe('the API next to the web app', () => {
  it('answers an unknown API address with JSON, not the web page', async () => {
    for (const method of ['get', 'post', 'put', 'delete'] as const) {
      const res = await request(app)[method]('/api/does-not-exist');
      expect(res.status).toBe(404);
      expect(res.headers['content-type']).toMatch(/json/);
      expect(res.body).toEqual({ error: 'Not found.' });
    }
  });

  it('keeps the health check and the share routes working', async () => {
    expect((await request(app).get('/api/health')).body).toEqual({ ok: true });
    const created = await request(app)
      .post('/api/shares')
      .send({ title: 'x', content: { type: 'doc', content: [{ type: 'paragraph' }] } });
    expect(created.status).toBe(201);
    const shared = await request(app).get(`/api/shares/${created.body.token}`);
    expect(shared.status).toBe(200);
  });
});

describe('without a web app folder', () => {
  it('answers only the API', async () => {
    const apiOnly = createApp({ generator: { generate: async () => [] } });
    expect((await request(apiOnly).get('/api/health')).status).toBe(200);
    expect((await request(apiOnly).get('/')).status).toBe(404);
    expect((await request(apiOnly).get('/api/nope')).body).toEqual({ error: 'Not found.' });
  });
});
