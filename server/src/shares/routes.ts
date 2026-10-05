import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import express, { type Request, type Response, type Router } from 'express';
import { z } from 'zod';
import { WindowLimiter } from '../limits.js';
import { sanitizeDocument, sanitizeTitle, SanitizeError } from './sanitize.js';
import type { ShareStore } from './store.js';

export interface SharesOptions {
  store: ShareStore;
  /** New links each client address may create per hour. */
  createPerHour?: number;
  /** Updates and removals each client address may make per minute. */
  writesPerMinute?: number;
  /** Views each client address may make per minute. */
  readsPerMinute?: number;
  now?: () => number;
}

const MAX_CONTENT_CHARS = 300_000;
// 16 random bytes, written in base64url. There are 2^128 possible links, so none can be guessed.
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{22}$/;

const ShareBody = z.object({ title: z.string().max(1000), content: z.unknown() });

const hashKey = (key: string) => createHash('sha256').update(key).digest('hex');

function keyMatches(key: string, expectedHash: string): boolean {
  const actual = Buffer.from(hashKey(key));
  const expected = Buffer.from(expectedHash);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function bearerKey(req: Request): string | undefined {
  return /^Bearer (\S+)$/.exec(req.get('authorization') ?? '')?.[1];
}

export function createSharesRouter({
  store,
  createPerHour = 10,
  writesPerMinute = 60,
  readsPerMinute = 120,
  now = Date.now,
}: SharesOptions): Router {
  const router = express.Router();
  const creates = new WindowLimiter(createPerHour, 60 * 60_000, now);
  const writes = new WindowLimiter(writesPerMinute, 60_000, now);
  const reads = new WindowLimiter(readsPerMinute, 60_000, now);

  router.use(express.json({ limit: '512kb' }));
  router.use((_req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
    next();
  });

  const tooMany = (res: Response) =>
    void res.status(429).set('Retry-After', '60').json({ error: 'Too many requests. Wait a minute and try again.' });

  /** Checks the body and returns the cleaned title and content, or answers with an error and returns null. */
  function readBody(req: Request, res: Response) {
    const body = ShareBody.safeParse(req.body);
    if (!body.success) {
      res.status(400).json({ error: 'The request must have a title and content.' });
      return null;
    }
    try {
      const content = sanitizeDocument(body.data.content);
      if (JSON.stringify(content).length > MAX_CONTENT_CHARS) {
        res.status(413).json({ error: 'The document is too large to share.' });
        return null;
      }
      return { title: sanitizeTitle(body.data.title), content };
    } catch (error) {
      if (error instanceof SanitizeError) {
        res.status(400).json({ error: error.message });
        return null;
      }
      throw error;
    }
  }

  /** Finds the share and checks the owner's key. Answers with an error and returns null when either fails. */
  async function authorize(req: Request, res: Response) {
    const token = String(req.params.token);
    const record = TOKEN_PATTERN.test(token) ? await store.get(token) : undefined;
    if (!record) {
      res.status(404).json({ error: 'This shared script does not exist or is no longer shared.' });
      return null;
    }
    const key = bearerKey(req);
    if (!key || !keyMatches(key, record.manageKeyHash)) {
      res.status(403).json({ error: 'The management key is missing or wrong.' });
      return null;
    }
    return record;
  }

  router.post('/', async (req, res) => {
    if (!creates.tryHit(req.ip ?? 'unknown')) return tooMany(res);
    const body = readBody(req, res);
    if (!body) return;

    const token = randomBytes(16).toString('base64url');
    const manageKey = randomBytes(32).toString('base64url');
    const time = now();
    await store.create({ token, ...body, manageKeyHash: hashKey(manageKey), createdAt: time, updatedAt: time });
    res.status(201).json({ token, manageKey, updatedAt: time });
  });

  router.get('/:token', async (req, res) => {
    if (!reads.tryHit(req.ip ?? 'unknown')) return tooMany(res);
    const token = String(req.params.token);
    const record = TOKEN_PATTERN.test(token) ? await store.get(token) : undefined;
    if (!record) {
      res.status(404).json({ error: 'This shared script does not exist or is no longer shared.' });
      return;
    }
    res.json({ title: record.title, content: record.content, updatedAt: record.updatedAt });
  });

  router.put('/:token', async (req, res) => {
    if (!writes.tryHit(req.ip ?? 'unknown')) return tooMany(res);
    const record = await authorize(req, res);
    if (!record) return;
    const body = readBody(req, res);
    if (!body) return;

    const updatedAt = Math.max(now(), record.updatedAt + 1);
    if (!(await store.update(record.token, { ...body, updatedAt }))) {
      res.status(404).json({ error: 'This shared script does not exist or is no longer shared.' });
      return;
    }
    res.json({ updatedAt });
  });

  router.delete('/:token', async (req, res) => {
    if (!writes.tryHit(req.ip ?? 'unknown')) return tooMany(res);
    const record = await authorize(req, res);
    if (!record) return;
    await store.delete(record.token);
    res.status(204).end();
  });

  return router;
}
