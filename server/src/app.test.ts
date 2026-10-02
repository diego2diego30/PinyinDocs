import Anthropic from '@anthropic-ai/sdk';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, type AppOptions } from './app.js';
import { GenerationError, type Example } from './examples.js';

const sample: Example[] = [{ hanzi: '我是学生。', english: 'I am a student.' }];

function setup(generate: (...args: never[]) => Promise<Example[]> = async () => sample, options: Partial<AppOptions> = {}) {
  const generator = { generate: vi.fn(generate) };
  const app = createApp({ generator, ...options });
  return { generator, post: (body: unknown) => request(app).post('/api/examples').send(body as object) };
}

const apiError = (status: number) =>
  Anthropic.APIError.generate(status, { error: { type: 'x', message: 'boom' } }, 'boom', new Headers());

afterEach(() => vi.restoreAllMocks());

describe('POST /api/examples', () => {
  it('returns examples', async () => {
    const { post } = setup();
    const res = await post({ word: '是', meaning: 'to be' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ examples: sample });
  });

  it.each([{}, { word: 'hello' }, { word: '是', meaning: 5 }, { word: '' }])('rejects %j', async (body) => {
    const { post, generator } = setup();
    expect((await post(body)).status).toBe(400);
    expect(generator.generate).not.toHaveBeenCalled();
  });

  it('rejects a large body', async () => {
    const { post } = setup();
    expect((await post({ word: '是', meaning: 'x'.repeat(10_000) })).status).toBe(413);
  });

  it('answers repeated requests from the cache', async () => {
    const { post, generator } = setup();
    await post({ word: '是', meaning: 'to be' });
    const again = await post({ word: '是', meaning: 'to be' });
    expect(again.body).toEqual({ examples: sample });
    expect(generator.generate).toHaveBeenCalledTimes(1);
    await post({ word: '是', meaning: 'correct' });
    expect(generator.generate).toHaveBeenCalledTimes(2);
  });

  it('runs one generation for requests that arrive at the same time', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const { post, generator } = setup(async () => {
      await gate;
      return sample;
    });
    const all = Promise.all([post({ word: '是' }), post({ word: '是' }), post({ word: '是' })]);
    await vi.waitFor(() => expect(generator.generate).toHaveBeenCalled());
    release();
    const results = await all;
    expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(generator.generate).toHaveBeenCalledTimes(1);
  });

  it('does not cache a failure', async () => {
    const generate = vi
      .fn<() => Promise<Example[]>>()
      .mockRejectedValueOnce(new GenerationError('No usable sentences were generated. Try again.'))
      .mockResolvedValue(sample);
    const { post } = setup(generate);
    const first = await post({ word: '是' });
    expect(first.status).toBe(502);
    expect(first.body.error).toMatch(/usable sentences/);
    expect((await post({ word: '是' })).status).toBe(200);
    expect(generate).toHaveBeenCalledTimes(2);
  });

  describe('limits', () => {
    it('limits generation per client but still serves cached answers', async () => {
      const { post, generator } = setup(undefined, { perMinute: 2 });
      expect((await post({ word: '一' })).status).toBe(200);
      expect((await post({ word: '二' })).status).toBe(200);
      const blocked = await post({ word: '三' });
      expect(blocked.status).toBe(429);
      expect(blocked.headers['retry-after']).toBe('60');
      expect((await post({ word: '一' })).status).toBe(200);
      expect(generator.generate).toHaveBeenCalledTimes(2);
    });

    it('allows requests again after the minute passes', async () => {
      let time = 0;
      const { post } = setup(undefined, { perMinute: 1, now: () => time });
      expect((await post({ word: '一' })).status).toBe(200);
      expect((await post({ word: '二' })).status).toBe(429);
      time = 61_000;
      expect((await post({ word: '二' })).status).toBe(200);
    });

    it('stops at the daily cap for the whole server', async () => {
      const { post } = setup(undefined, { perMinute: 100, perDay: 2 });
      await post({ word: '一' });
      await post({ word: '二' });
      const res = await post({ word: '三' });
      expect(res.status).toBe(503);
      expect(res.body.error).toMatch(/daily limit/);
    });
  });

  describe('errors from the Anthropic API', () => {
    it.each([
      [401, 503, /not set up/],
      [403, 503, /not set up/],
      [429, 503, /busy/],
      [500, 502, /returned an error/],
    ])('maps API status %i to %i', async (apiStatus, status, message) => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const { post } = setup(async () => {
        throw apiError(apiStatus);
      });
      const res = await post({ word: '是' });
      expect(res.status).toBe(status);
      expect(res.body.error).toMatch(message);
      expect(JSON.stringify(res.body)).not.toContain('boom');
    });

    it('maps a connection failure to 502', async () => {
      const { post } = setup(async () => {
        throw new Anthropic.APIConnectionError({ message: 'offline' });
      });
      expect((await post({ word: '是' })).status).toBe(502);
    });

    it('maps an unexpected error to 500 without leaking details', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const { post } = setup(async () => {
        throw new Error('secret internals');
      });
      const res = await post({ word: '是' });
      expect(res.status).toBe(500);
      expect(JSON.stringify(res.body)).not.toContain('secret');
    });
  });
});

describe('GET /api/health', () => {
  it('reports ok', async () => {
    const app = createApp({ generator: { generate: async () => sample } });
    expect((await request(app).get('/api/health')).body).toEqual({ ok: true });
  });
});
