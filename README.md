# Soundwave

An invite-only artist distribution club — a clean, self-contained release workflow modeled on FreshTunes' release process. **Phase 1 uses a manual human bridge**: submissions enter the admin queue, where a human verifies identity, downloads media/metadata, distributes externally, and marks the release Accepted.

## Run it

```bash
cd "C:\Users\itsfr\OneDrive\Documents\Soundwave"
npm install
npm start
```

Open **http://localhost:3000**.

Requires **Node.js 22+** (better-sqlite3 13 ships prebuilt binaries for modern Node). No external database or cloud services are needed.

On first run the app automatically creates:

- `./data/soundwave.db` (SQLite)
- `./uploads/artwork`, `./uploads/audio`, `./uploads/video`

The **first registered account automatically becomes the approved Admin**. Every later application starts as `pending` until the admin verifies it.

## Stack

- Express.js + `express-session` + `bcryptjs`
- `better-sqlite3` local SQLite database
- `multer` local uploads served from `/uploads`
- Tailwind CSS (CDN) + modular vanilla JavaScript in `public/js`
- Distribution limited to **Spotify, Apple Music and Amazon Music** — no advanced options

## Workflow

1. **Apply / log in.** Pending members see a verification status card.
2. **Admin console.** Approve/reject members; review releases; verify Spotify ownership; download WAV/FLAC/MP4/cover art; copy metadata as JSON or formatted text; change statuses; clear heavy media while keeping metadata.
3. **Member portal.** Four catalog tabs: Drafts, Processing, Accepted and Deleted.
4. **Create New Release.** Five-tab wizard: Details → Tracklist → Settings → Release Check → Overview. Single-open track accordions, detailed credits, custom instruments, royalty splits, and strict file-type validation with square-artwork checks. Settings offer only Spotify, Apple Music and Amazon Music, worldwide release, and ASAP or exact release date.
5. **Submit.** The release enters Processing for manual admin review and distribution.

## Phase 1 scope

- **No automated DSP delivery.** No DDEX or direct Spotify/Apple Music/Amazon Music publishing. Admin performs distribution manually and switches status to Accepted (or Deleted).
- **No automated royalty payouts.** Splits are stored and validated as metadata (must total 100%) for manual application later.
- **No FreshTunes import or password scraping.** Releases are created from scratch with user uploads and verified by an admin.

## Data model

- `users` — email, bcrypt hash, artist name, Spotify artist link, status (`pending`/`approved`/`rejected`), admin flag.
- `releases` — owner, status (`draft`/`processing`/`accepted`/`deleted`), full wizard data as JSON.
- `files` — tracked uploads per release (kind, field, disk path, original name, size) for downloads and media clearing.
