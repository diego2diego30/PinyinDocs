# PinyinDocs: instructions for coding agents

## Rules
- Write all replies in ASD-STE100 Simplified Technical English: short sentences, simple words, one meaning per word.
- Ask before you install anything outside this project folder.
- Do not commit, push, open a pull request or merge unless the user asks.
- Never run destructive git commands. Keep changes small.
- Run `npm run typecheck` and `npm test` before you say that something works.
- Tell the user what you did not test. Report exact error messages.
- After a code change, prove that a new test can fail: break the code on purpose, see the test fail, restore the file, and check it with `git diff`.
- `ANTHROPIC_API_KEY` costs money. Never print it, log it or commit it. Do not commit `.env`.

## What the app does
A web editor for scripts for a Chinese class. When the user highlights Chinese text, the sidebar shows:
- the pinyin as spoken in that sentence, with tone changes (一 is yī, but yí before a 4th tone),
- the surrounding word,
- CC-CEDICT definitions (CC BY-SA 4.0, so the app shows credit),
- all readings of the character, with the one used in this sentence marked,
- AI example sentences. The server calls the Claude API. The browser adds the pinyin.

Scripts are saved in the browser (IndexedDB). The app works offline (service worker). A script can be shared as a read-only link, `/s/<22 characters>`. The owner keeps a secret management key on their device. The server stores only its SHA-256 hash.

## Layout
npm workspaces:
- `web/`: React 19, TypeScript, Vite 8, TipTap 3, pinyin-pro, idb, vite-plugin-pwa.
  - `web/src/dictionary/`: lookup logic.
  - `web/src/components/`: Editor, Sidebar, ExampleSentences, ShareDialog, SharedView.
  - `web/src/storage/documents.ts`.
  - `web/scripts/build-dictionary.mjs`: writes `web/public/dict/cedict.txt` from the `cedict-json` package. `predev`, `prebuild` and `pretest` run it.
- `server/`: Express 5, TypeScript (NodeNext, so imports end in `.js`), zod 4, pg, @anthropic-ai/sdk, compression.
  - `server/src/app.ts`: routes and static serving. `server/src/index.ts`: start-up.
  - `server/src/examples.ts`: the Claude call.
  - `server/src/shares/`: sanitizer, routes, stores (memory and Postgres).
  - `server/migrations/`: SQL. The server applies them at start, under a Postgres session lock.

The server also serves the built web app, so the whole site has one address.

## Commands
Node 22 (see `.node-version`).
- `npm install`, `npm run build`, `npm start`, then open http://localhost:8787.
- At start, two warnings are normal: no `ANTHROPIC_API_KEY`, and no `DATABASE_URL` (share links then live in memory).
- Development: `npm run dev:server` and `npm run dev` in two terminals, then http://localhost:5173. Offline mode does not work there. Browser storage is separate for each address.
- `npm run typecheck`, `npm test`. Web has 83 unit tests. Server has 160; 9 need Postgres and are skipped unless `TEST_DATABASE_URL` is set.
- Browser tests: `npx playwright install chromium` once (it installs outside the project, so ask first), then `npx playwright test` in `web/`. They start the real server.

## Settings (environment variables)
- `ANTHROPIC_API_KEY`: for example sentences.
- `EXAMPLES_MODEL`: default `claude-opus-5-5`. Cheaper: `claude-haiku-4-5`.
- `EXAMPLES_PER_DAY` (default 1000), `EXAMPLES_PER_MINUTE` (20), `SHARES_PER_HOUR` (10), `PORT` (8787).
- `DATABASE_URL`: Postgres. With `NODE_ENV=production`, the server does not start without it.
- `TRUST_PROXY=1` behind a reverse proxy. `STATIC_DIR` for another web folder.

## Deployment
Target: Render free (web service) with Neon free (Postgres). See `render.yaml` and the README.
- Build command: `npm ci --include=dev && npm run build`. With `NODE_ENV=production`, a plain `npm ci` skips the dev packages, and the build fails.
- Use the Neon direct connection string, not the pooled one (`-pooler`). The migration code needs a session lock.
- `render.yaml` deploys branch `phase-1-web-mvp`. Change it to `main` after the merge.
- Docker was removed on purpose. Heroku and Azure F1 were rejected (card needed; 165 MB/day bandwidth).

## Lessons
- In browser tests, wait for "Saving..." and then "Saved on this device" before you move the cursor. If not, a late editor update can overwrite the highlight.
- A function stored in React state must be set as `setState(() => fn)`. Otherwise React calls it.
- `DocumentStore.update` must ignore fields that are undefined.
- A new visitor downloads about 4.3 MB (3.9 MB is the compressed dictionary).

## Known gaps
- No user accounts. Anyone who can reach the server can spend the API budget, up to the limits.
- Rate limits and the sentence cache live in one process. With `TRUST_PROXY=1`, a client can send a false address and avoid the limit for each visitor. The daily limit still applies.
- The main bundle is 930 kB (pinyin-pro is large).
- The sidebar can show an extra "variant of ..." entry.
- Not built: stroke-order animation (check the Arphic license of the stroke data first), iOS and macOS apps in SwiftUI (React Native was rejected), user accounts.

## State on 2026-10-04 (update this section)
- Pull request #1, `phase-1-web-mvp` to `main`, is open. CI passed on commit 757f55d: web 83, server 160 (with Postgres 16), and the build.
- Tested on macOS with Node 22.23.1: build, start, lookup, share link opened as another visitor, typecheck, unit tests.
- Not tested: offline mode (the service worker did not register in the Claude app's browser pane; check in Chrome or Safari), Playwright, Safari and Firefox, a real API key, Neon, Render.
- Next step: the user signs in to Neon and Render. Then create the Neon project and the Render Blueprint. The user types `DATABASE_URL` and `ANTHROPIC_API_KEY`. Then do the check list in the README on the live site.
