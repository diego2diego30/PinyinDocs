import { createApp } from './app.js';
import { ClaudeExampleGenerator } from './examples.js';

if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
  console.warn(
    'ANTHROPIC_API_KEY is not set. Example sentences will fail until the server has Anthropic credentials.',
  );
}

const port = Number(process.env.PORT ?? 8787);
createApp({
  generator: new ClaudeExampleGenerator(),
  perMinute: Number(process.env.EXAMPLES_PER_MINUTE ?? 20),
  perDay: Number(process.env.EXAMPLES_PER_DAY ?? 1000),
}).listen(port, () => console.log(`PinyinDocs server listening on http://localhost:${port}`));
