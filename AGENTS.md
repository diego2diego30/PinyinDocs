# PinyinDocs: instructions for coding agents

## Rules
- Write all replies in ASD-STE100 Simplified Technical English: short sentences, simple words, one meaning per word.
- Ask before you install anything outside this project folder.
- Do not commit, push, open a pull request or merge unless the user asks.
- Never run destructive git commands. Keep changes small.
- Run `npm run typecheck` and `npm test` before you say that something works.
- Tell the user what you did not test. Report exact error messages.
- After a code change, prove that a new test can fail: break the code on purpose, see the test fail, restore the file, and check it with `git diff`.
- `GEMINI_API_KEY` is secret. Paid plans cost money. Never print it, log it or commit it. Do not commit `.env`.

## Git workflow on the user's machine
The user develops on this machine. These steps keep the repository safe. The rules above still apply: ask before you commit, push or open a pull request.
- Before you start, run `git status`. If files are changed, do not pull over them. Tell the user.
- Update `main`: `git fetch origin`, `git checkout main`, `git pull --ff-only`, `npm install`, `npm run build`. If `git pull --ff-only` fails, stop and tell the user. Do not merge or reset.
- Never commit on `main`. Make a branch from `main`: `git checkout -b <short-name>`.
- Before a commit: `npm run typecheck` and `npm test`. Run `git status` and `git diff`. Do not add `.env` or other secrets.
- To send the work, when the user asks: `git push -u origin <branch>`, then `gh pr create --base main`. Do not merge the pull request unless the user asks.
- To switch branch with changed files, run `git stash push -u -m "<why>"`. Run `git stash pop` after. Tell the user.
- After a pull request is merged: `git checkout main`, `git pull --ff-only`, `git branch -d <branch>`.
- Never use: `git push --force`, `git reset --hard`, `git clean -fd`, `git checkout .`, `git restore .`, `git branch -D`, `git commit --no-verify`. Never rebase a branch that is already pushed.
- If a command fails and you do not know why, stop. Send the exact error to the user.

## What the app does
A web editor for scripts for a Chinese class. When the user highlights Chinese text, the sidebar shows:
- the pinyin as spoken in that sentence, with tone changes (一 is yī, but yí before a 4th tone),
- the surrounding word,
- CC-CEDICT definitions (CC BY-SA 4.0, so the app shows credit),
- all readings of the character, with the one used in this sentence marked,
- AI example sentences. The server calls the Gemini API. The browser adds the pinyin.

Scripts are saved in the browser (IndexedDB). The app works offline (service worker). A script can be shared as a read-only link, `/s/<22 characters>`. The owner keeps a secret management key on their device. The server stores only its SHA-256 hash.

## Languages
- Each script has a language: Chinese (`zh`, also when none is stored), Italian (`it`) or French (`fr`). `web/src/language.ts` has the list.
- Italian and French share one lookup, `web/src/dictionary/words.ts`. Their data comes from the `@langle/it`, `@langle/it-en`, `@langle/fr` and `@langle/fr-en` packages (CC BY-SA 4.0, some meanings written by AI). The versions are exact.
- `web/scripts/build-words.mjs` writes `italian.txt` and `french.txt` in `web/public/dict/`. The phone downloads a dictionary only when a script of that language is open.
- The data has IPA for base words, not for most other forms. Example sentences are only for Chinese.
- A shared script does not store its language. `guessLanguage` guesses it, and the reader can change it.

## Layout
npm workspaces:
- `web/`: React 19, TypeScript, Vite 8, TipTap 3, pinyin-pro, idb, vite-plugin-pwa.
  - `web/src/dictionary/`: lookup logic. It runs in a Web Worker (`worker.ts`). `load.ts` is the page's side of it. Import `pinyin-pro` only in code that the worker runs.
  - `web/src/components/`: Editor, Sidebar, ExampleSentences, ShareDialog, SharedView.
  - `web/src/storage/documents.ts`.
  - `web/scripts/build-dictionary.mjs`: writes `web/public/dict/cedict.txt` from the `cedict-json` package. `predev`, `prebuild` and `pretest` run it.
- `server/`: Express 5, TypeScript (NodeNext, so imports end in `.js`), zod 4, pg, compression.
  - `server/src/app.ts`: routes and static serving. `server/src/index.ts`: start-up.
  - `server/src/examples.ts`: the Gemini call.
  - `server/src/shares/`: sanitizer, routes, stores (memory and Postgres).
  - `server/migrations/`: SQL. The server applies them at start, under a Postgres session lock.

The server also serves the built web app, so the whole site has one address.

## Commands
Node 22 (see `.node-version`).
- `npm install`, `npm run build`, `npm start`, then open http://localhost:8787.
- At start, two warnings are normal: no `GEMINI_API_KEY`, and no `DATABASE_URL` (share links then live in memory).
- Development: `npm run dev:server` and `npm run dev` in two terminals, then http://localhost:5173. Offline mode does not work there. Browser storage is separate for each address.
- `npm run typecheck`, `npm test`. Web has 94 unit tests. Server has 170; 9 need Postgres and are skipped unless `TEST_DATABASE_URL` is set.
- Browser tests: `npx playwright install chromium` once (it installs outside the project, so ask first), then `npx playwright test` in `web/`. They start the real server.

## Settings (environment variables)
- `GEMINI_API_KEY`: for example sentences.
- `EXAMPLES_MODEL`: default `gemini-2.5-flash-lite`.
- `EXAMPLES_PER_DAY` (default 1000), `EXAMPLES_PER_MINUTE` (20), `SHARES_PER_HOUR` (10), `PORT` (8787).
- `DATABASE_URL`: Postgres. With `NODE_ENV=production`, the server does not start without it.
- `SITE_URL`: the public address, for the build. iMessage needs it to show the link picture (`web/public/link-preview.png`).
- `TRUST_PROXY=1` behind a reverse proxy. `STATIC_DIR` for another web folder.

## Deployment
Target: Render free (web service) with Neon free (Postgres). See `render.yaml` and the README.
- Build command: `npm ci --include=dev && npm run build`. With `NODE_ENV=production`, a plain `npm ci` skips the dev packages, and the build fails.
- Use the Neon direct connection string, not the pooled one (`-pooler`). The migration code needs a session lock.
- `render.yaml` deploys branch `main`.
- Docker was removed on purpose. Heroku and Azure F1 were rejected (card needed; 165 MB/day bandwidth).

## Lessons
- In browser tests, wait for "Saving..." and then "Saved on this device" before you move the cursor. If not, a late editor update can overwrite the highlight.
- A function stored in React state must be set as `setState(() => fn)`. Otherwise React calls it.
- `DocumentStore.update` must ignore fields that are undefined.
- `crypto.randomUUID`, `navigator.clipboard` and service workers need HTTPS or `localhost`. A phone that opens a computer's Wi-Fi address uses plain HTTP, so the app must not depend on them. `newId()` in `web/src/storage/documents.ts` falls back to `getRandomValues`.
- iOS moves the page when the keyboard opens and reports the new size late. On phones the app is fixed to the visible area and only `.page` scrolls. `web/src/components/useCard.ts` sets the size. Do not position the card from scroll events.
- While the keyboard opens, `visualViewport.offsetTop` can be about 370 px for a moment although the screen did not move. Do not use it before the events have stopped.
- iOS draws its Cut/Copy menu above all web content. The card clears the browser selection when it opens, and `lookupMark.ts` marks the text instead.
- When iOS gives the focus on a tap, it can move the page. `Editor.tsx` handles taps on all of `.page`. On white space it stops the tap action of iOS and focuses with `preventScroll`.
- The app saves the dictionary itself (`download.ts`). Do not add it to the service worker's file list: it then downloads two times.
- The top bar in `web/index.html` shows before the program starts. Keep it the same as `Shell.tsx`.
- A new visitor downloads about 4.3 MB (3.9 MB is the compressed dictionary).

## Known gaps
- No user accounts. Anyone who can reach the server can spend the API budget, up to the limits.
- Rate limits and the sentence cache live in one process. With `TRUST_PROXY=1`, a client can send a false address and avoid the limit for each visitor. The daily limit still applies.
- The main bundle is 650 kB. The worker is 290 kB (pinyin-pro is large).
- The sidebar can show an extra "variant of ..." entry.
- Not built: stroke-order animation (check the Arphic license of the stroke data first), iOS and macOS apps in SwiftUI (React Native was rejected), user accounts.

## State on 2026-10-04 (update this section)
- Pull request #1, `phase-1-web-mvp` to `main`, is open. CI passed on commit 8db7e27. The user approved commit and push of the Gemini change. Check GitHub for the new CI result.
- Before this session: macOS build, start, lookup, and share link as another visitor were tested.
- This session: npm install, typecheck, build, and tests passed. Web: 83 passed. Server: 161 passed, 9 Postgres tests skipped.
- The first restricted test run failed with `TypeError: Cannot read properties of null (reading 'address')`. The tests passed with local server ports enabled.
- Changed example sentences from Claude to Gemini 2.5 Flash-Lite at the user's request. Settings now use GEMINI_API_KEY. Tests use fake API responses.
- Changed the JSON response type to text on purpose. The new request test failed. Restored the code and checked the diff.
- The user created a Neon project. The user is setting up a Render Blueprint. Database access has not been tested.
- Not tested: a real Gemini key, sentence quality from Gemini, Neon access, Render build and start, live lookup, private-window share links, share links after a restart, offline mode, Playwright, Safari, or Firefox.
- Next step: check CI after the Gemini push. Reload the Render Blueprint form on phase-1-web-mvp. Render needs GEMINI_API_KEY. Then run the live-site checks in README.md.

## State on 2026-10-05 (phone check)
- Found: over plain HTTP at a non-localhost address, the app showed "Local storage is not available: crypto.randomUUID is not a function". Fixed with `newId()`. Two new unit tests fail without the fix; the file was restored and checked with `git diff`.
- Changed `web/src/styles.css`: on screens up to 900 px wide, the lookup panel stays at the bottom of the screen. No automated test covers this CSS.
- Tested in Chromium (phone-size screen, touch) over a non-localhost HTTP address: the editor loads, saving, lookup and share work. The copy-link button cannot copy there and shows a message. Offline mode does not work over plain HTTP.
- After the merge with the remote branch: typecheck passed. Web: 85 passed. Server: 161 passed, 9 Postgres tests skipped. Playwright: 24 passed.
- Not tested: a real iPhone, Safari, touch selection handles on iOS, a public tunnel for the phone, a real Gemini key.
- Pull request #1 was merged into `main` (merge commit 8700b86). CI passed on the PR head. `render.yaml` now deploys `main`. A Render Blueprint made from `phase-1-web-mvp` must be linked to `main` in Render.

## Two versions (2026-12-26)
- Full version: this repository, on Render. Pages version: built files only, in the public repository `pinyindocs-site`.
- Change code only here. `./publish-pages.sh` builds the Pages version and pushes it. Run it only when the user asks.
- `web/src/hasServer.ts` hides share links and AI example sentences in the Pages build (`VITE_NO_SERVER=1`).
- `npm run test:pages -w web` tests the Pages build in Chromium.
- Not tested: the real GitHub Pages site, Safari, a real iPhone.
