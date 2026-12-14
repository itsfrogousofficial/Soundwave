# Deploying Soundwave to Render + Google Drive

## 1. Push the code to GitHub
This repo is already committed locally. Push it to GitHub, then in Render choose
**New → Web Service → your `Soundwave` repo**. `render.yaml` fills in the build/start commands.

- Build: `npm install`
- Start: `node server.js`
- Health check: `/api/health`

## 2. Create free Google Drive credentials (no card)
1. Go to <https://console.cloud.google.com/> and create a project.
2. Enable **Google Drive API**.
3. Configure the **OAuth consent screen** as External / Testing and add your Google account as a test user.
4. Create credentials → **OAuth client ID** → Web application.
5. Add this authorized redirect URI exactly:
   `http://localhost:3001/callback`
6. Copy the **Client ID** and **Client secret**.

## 3. Choose which Google account stores the music
If you have several Google accounts, run the helper locally:

```bash
# put the client ID/secret in .env first (see .env.example)
node scripts/authorize-drive.js
```

Open the URL it prints and **sign in with the account that has enough Drive space**.
The script prints a `GOOGLE_REFRESH_TOKEN` and the account's used/quota so you can confirm you picked the right one.

## 4. Render environment variables
In your Render service → **Environment**, add:

| Key | Value |
|---|---|
| `SESSION_SECRET` | any long random string |
| `GOOGLE_CLIENT_ID` | from step 2 |
| `GOOGLE_CLIENT_SECRET` | from step 2 |
| `GOOGLE_REFRESH_TOKEN` | printed by the script |
| `GOOGLE_REDIRECT_URI` | `http://localhost:3001/callback` |
| `DRIVE_ROOT_FOLDER` | `Soundwave` |
| `MAX_UPLOAD_MB` | `120` |

When these are set, uploads are streamed straight to Google Drive and **nothing large is stored on Render**.

## 5. Keep the free service awake
Render's free tier sleeps when idle. Add a free monitor at <https://uptimerobot.com> that checks
`https://<your-app>.onrender.com/api/health` every 5 minutes.

## Google Drive layout
Each release creates a folder named after the album:

```
Soundwave/
  <Album Name>/
    audio/        *.wav / *.flac
    video/        *.mp4 / *.mov
    artwork/      cover image
    manifest.txt  readable metadata + credits + splits
    metadata.json full machine-readable record
```

Download that folder to get everything. The admin console's download buttons redirect to Drive.

## ⚠ Important remaining limitation
The **SQLite database (`data/soundwave.db`) is still on the server's local disk**, which Render does not persist. Accounts and release metadata will reset when the service restarts or redeploys. Media files are safe in Drive, but the database needs to move to a free hosted Postgres (Neon/Supabase) before this is safe for real use.
