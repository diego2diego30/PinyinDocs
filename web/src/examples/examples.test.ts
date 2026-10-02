import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { canHaveExamples, ExamplesError, requestExamples } from './api';
import { ExampleCache } from './cache';

const sample = [{ hanzi: '我是学生。', english: 'I am a student.' }];

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

afterEach(() => vi.unstubAllGlobals());

describe('canHaveExamples', () => {
  it.each([
    ['是', true],
    ['银行', true],
    ['一二三四五六七八', true],
    ['一二三四五六七八九', false],
    ['3D打印', false],
    ['A', false],
    ['', false],
  ])('%s → %s', (word, expected) => expect(canHaveExamples(word)).toBe(expected));
});

describe('requestExamples', () => {
  it('posts the word and meaning and returns the sentences', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ examples: sample }));
    vi.stubGlobal('fetch', fetchMock);

    expect(await requestExamples('是', 'to be')).toEqual(sample);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/examples');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ word: '是', meaning: 'to be' });
  });

  it('cuts a long meaning to the length the server accepts', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ examples: sample }));
    vi.stubGlobal('fetch', fetchMock);
    await requestExamples('是', 'x'.repeat(500));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).meaning).toHaveLength(300);
  });

  it('shows the server message when the server refuses', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ error: 'Too many requests. Wait a minute and try again.' }, 429)));
    await expect(requestExamples('是', '')).rejects.toThrow('Too many requests. Wait a minute and try again.');
  });

  it('gives a plain message when the error body is not JSON', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>Bad gateway</html>', { status: 502 })));
    await expect(requestExamples('是', '')).rejects.toThrow('HTTP 502');
  });

  it.each([{ examples: [] }, { examples: [{ hanzi: 5 }] }, { nope: true }, null])('rejects the body %j', async (body) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(body)));
    await expect(requestExamples('是', '')).rejects.toThrow(ExamplesError);
  });

  it('says so when the device is offline', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(requestExamples('是', '')).rejects.toThrow(/offline/);
  });

  it('says the server could not be reached when the device is online', async () => {
    vi.stubGlobal('navigator', { onLine: true });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(requestExamples('是', '')).rejects.toThrow(/Could not reach the server/);
  });

  it('passes an abort through unchanged', async () => {
    const controller = new AbortController();
    controller.abort();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new DOMException('Aborted', 'AbortError')));
    const error = await requestExamples('是', '', controller.signal).catch((e) => e);
    expect(error).not.toBeInstanceOf(ExamplesError);
    expect(error.name).toBe('AbortError');
  });
});

describe('ExampleCache', () => {
  it('stores and returns sentences for a word and meaning', async () => {
    const cache = await ExampleCache.open('examples-test');
    expect(await cache.get('是', 'to be')).toBeUndefined();
    await cache.put('是', 'to be', sample);
    expect(await cache.get('是', 'to be')).toEqual(sample);
    expect(await cache.get('是', 'correct')).toBeUndefined();
    cache.close();
  });

  it('keeps sentences after the database is closed and opened again', async () => {
    const first = await ExampleCache.open('examples-reopen');
    await first.put('银行', 'bank', sample);
    first.close();
    const second = await ExampleCache.open('examples-reopen');
    expect(await second.get('银行', 'bank')).toEqual(sample);
    second.close();
  });
});
