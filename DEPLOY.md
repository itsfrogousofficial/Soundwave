# Deploying Soundwave

## Production (Vercel) — current
- **URL:** https://soundwave-uk.vercel.app (the old `soundwave-ochre.vercel.app` 301-redirects here)
- **Database:** Neon Postgres (`red-salad-46110914`, branch `production`) via `DATABASE_URL`
- **Media:** Google Drive (`horizonstudiosgb@gmail.com`), folder format:
  ```
  Soundwave/<Album Name>/{audio,video,artwork}/ + manifest.txt + metadata.json
  ```
- **Uploads:** browser → Google Drive directly (resumable upload session). Vercel never stores media.
- **Git:** `itsfrogousofficial/Soundwave` is connected — every push to `main` auto-deploys.

Environment variables are set in Vercel (all hidden secrets):
`DATABASE_URL`, `SESSION_SECRET`, `NODE_ENV`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
`GOOGLE_REFRESH_TOKEN`, `GOOGLE_REDIRECT_URI`, `DRIVE_ROOT_FOLDER`, `MAX_UPLOAD_MB`.

Do not commit `.env` or `.env.local` — they are gitignored.

## Fallback (Render) — kept live for now
- **URL:** https://soundwave-schd.onrender.com
- Uses its own SQLite database (not shared with Vercel) and the same Google Drive account.
- Free tier sleeps; add a free UptimeRobot ping on `/api/health` every 5 minutes if you use it.

The broken duplicate `soundwave-uk` service was deleted.

## Local development
```bash
npm install
npm start
```
With no `DATABASE_URL`, the app uses local SQLite at `./data/soundwave.db` and stores uploads under `./uploads`.
Copy `.env.example` to `.env` to enable Google Drive locally.

## Neon setup (already done)
Neon CLI linked the existing project and installed skills + MCP for the `opencode` agent.
To view it: https://console.neon.tech/app/projects/red-salad-46110914/

Restart your agent to load the Neon MCP server.
