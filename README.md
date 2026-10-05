# PinyinDocs

## Deploy on Render with Neon

The settings are in `render.yaml`. The Node version is in `.node-version` (22).

### 1. Make the database on Neon

1. Sign in at https://neon.com and create a project. Select a region near the Render region (for example, AWS US West for Render Oregon).
2. Open **Connect**. Turn **Connection pooling** off. Copy the connection string. It must not contain `-pooler` in the host name.
   The server uses a session lock when it runs migrations. The pooled connection does not keep that lock.

### 2. Make the web service on Render

1. Sign in at https://render.com with GitHub. Give Render access to this repository.
2. Select **New** > **Blueprint**. Select this repository and the branch `phase-1-web-mvp`.
3. Render asks for two values:
   - `DATABASE_URL`: the Neon connection string from step 1.
   - `GEMINI_API_KEY`: your key. Create the key in Google AI Studio. Use a project on the free plan.
4. Select **Deploy**. The first build takes some minutes.
5. When the log shows `PinyinDocs server listening`, open the `onrender.com` address.

The server applies the database migrations itself when it starts.

### Check the site

1. Type a sentence, highlight a character, and look at the sidebar.
2. Create a share link. Open it in a private window. It must be read-only.
3. In Render, select **Manual Deploy** > **Restart service**. Open the share link again. It must still work, because Neon keeps it.
4. Select **Show example sentences**. This needs the API key.

### Settings

| Name | Value in render.yaml | Notes |
|---|---|---|
| `NODE_ENV` | `production` | The server does not start without `DATABASE_URL`. |
| `TRUST_PROXY` | `1` | Render is a reverse proxy. Without this, all visitors share one rate limit. |
| `EXAMPLES_PER_DAY` | `50` | Limits the API cost. |
| `EXAMPLES_MODEL` | not set | Default: `gemini-2.5-flash-lite`. |
| `DATABASE_URL`, `GEMINI_API_KEY` | entered in Render | Never put these in the repository. |

Gemini 2.5 Flash-Lite has a free plan with use limits. Check your limits in Google AI Studio. Google can use free-plan input and output to improve its products. The app sends the selected word and its meaning, not the whole script. See https://ai.google.dev/gemini-api/docs/pricing.

### Limits of the free plans

- Render free: the server sleeps after 15 minutes with no visits. The next visit waits 30 to 60 seconds.
- Neon free: 1 GB storage for each project.
- No user accounts: anyone who can open the site can use the example-sentence budget, up to the limits.
