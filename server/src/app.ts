import Anthropic from '@anthropic-ai/sdk';
import compression from 'compression';
import express from 'express';
import path from 'node:path';
import { ExampleInput, GenerationError, type Example, type ExampleGenerator } from './examples.js';
import { WindowLimiter } from './limits.js';
import { createSharesRouter, type SharesOptions } from './shares/routes.js';

export interface AppOptions {
  generator: ExampleGenerator;
  /** Turns on shared links. Leave out to run without them. */
  shares?: SharesOptions;
  /** Folder with the built web app. When given, the server also serves the site, so the site and the API share one address. */
  staticDir?: string;
  /** Generation requests allowed per client address each minute. Cached answers do not count. */
  perMinute?: number;
  /** Generation requests allowed for the whole server each day. */
  perDay?: number;
  now?: () => number;
}

const CACHE_LIMIT = 5000;

export function createApp({ generator, shares, staticDir, perMinute = 20, perDay = 1000, now = Date.now }: AppOptions) {
  const app = express();
  app.disable('x-powered-by');
  // Behind a reverse proxy, set TRUST_PROXY=1 so the rate limit sees each visitor's own address.
  app.set('trust proxy', process.env.TRUST_PROXY === '1');
  // The dictionary file is 9 MB as text and about 4 MB compressed.
  app.use(compression());

  const perClient = new WindowLimiter(perMinute, 60_000, now);
  const overall = new WindowLimiter(perDay, 24 * 60 * 60_000, now);
  const cache = new Map<string, Example[]>();
  const inFlight = new Map<string, Promise<Example[]>>();

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  if (shares) app.use('/api/shares', createSharesRouter({ now, ...shares }));

  app.post('/api/examples', express.json({ limit: '4kb' }), async (req, res) => {
    const parsed = ExampleInput.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid request.' });
      return;
    }
    const input = parsed.data;
    const key = `${input.word}|${input.meaning ?? ''}`;

    const cached = cache.get(key);
    if (cached) {
      res.json({ examples: cached });
      return;
    }

    let pending = inFlight.get(key);
    if (!pending) {
      if (!perClient.tryHit(req.ip ?? 'unknown')) {
        res.status(429).set('Retry-After', '60').json({ error: 'Too many requests. Wait a minute and try again.' });
        return;
      }
      if (!overall.tryHit('all')) {
        res.status(503).json({ error: 'The daily limit for example sentences is reached. Try again tomorrow.' });
        return;
      }
      pending = generator.generate(input);
      inFlight.set(key, pending);
      pending.then(
        (examples) => {
          if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value!);
          cache.set(key, examples);
        },
        () => undefined,
      ).finally(() => inFlight.delete(key));
    }

    try {
      res.json({ examples: await pending });
    } catch (error) {
      if (error instanceof GenerationError) {
        res.status(502).json({ error: error.message });
      } else if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
        console.error('Anthropic credentials were rejected:', error.message);
        res.status(503).json({ error: 'Example sentences are not set up on this server.' });
      } else if (error instanceof Anthropic.RateLimitError) {
        res.status(503).set('Retry-After', '30').json({ error: 'The sentence service is busy. Try again soon.' });
      } else if (error instanceof Anthropic.APIConnectionError) {
        res.status(502).json({ error: 'The sentence service could not be reached. Try again.' });
      } else if (error instanceof Anthropic.APIError) {
        console.error(`Anthropic API error ${error.status}:`, error.message);
        res.status(502).json({ error: 'The sentence service returned an error. Try again.' });
      } else {
        console.error('Unexpected error while generating examples:', error);
        res.status(500).json({ error: 'Example sentences are not working on this server right now.' });
      }
    }
  });

  // An unknown API address must answer in JSON, never with the web page.
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Not found.' });
  });

  if (staticDir) {
    const indexFile = path.join(staticDir, 'index.html');
    app.use(
      express.static(staticDir, {
        setHeaders(res, filePath) {
          // Vite puts a hash in each file name under /assets, so those files never change.
          const hashed = filePath.startsWith(path.join(staticDir, 'assets') + path.sep);
          res.setHeader('Cache-Control', hashed ? 'public, max-age=31536000, immutable' : 'no-cache');
        },
      }),
    );
    // Shared links such as /s/<token> are pages of the web app, not files.
    // An address that looks like a file (it has an extension) and does not exist is a real 404.
    app.use((req, res, next) => {
      if ((req.method !== 'GET' && req.method !== 'HEAD') || path.extname(req.path)) return next();
      res.set('Cache-Control', 'no-cache');
      res.sendFile(indexFile, (error) => error && next(error));
    });
  }

  app.use((error: { type?: string; status?: number }, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) return next(error);
    if (error.type === 'entity.too.large') {
      res.status(413).json({ error: 'The request is too large.' });
    } else if (error.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'The request is not valid JSON.' });
    } else {
      console.error('Unexpected server error:', error);
      res.status(500).json({ error: 'Something went wrong on the server.' });
    }
  });

  return app;
}
