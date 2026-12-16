'use strict';
const express = require('express');
const crypto = require('crypto');
const path = require('path');
const { PORT, SESSION_SECRET, PUBLIC_DIR, ROOT } = require('./config');
const { loadUser, publicUser } = require('./lib/middleware');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

// Stateless signed-cookie session. Works on both a normal Node server and
// serverless functions (no in-memory session store to lose between requests).
const SESSION_COOKIE = 'soundwave.user';
function sign(value) {
  return crypto.createHmac('sha256', SESSION_SECRET).update(String(value)).digest('base64url');
}
function readUserId(req) {
  const raw = (req.headers.cookie || '').split(';').map((c) => c.trim()).find((c) => c.startsWith(SESSION_COOKIE + '='));
  if (!raw) return null;
  const value = decodeURIComponent(raw.split('=').slice(1).join('='));
  const bits = value.split('.');
  if (bits.length !== 3 || bits[0] !== '1') return null;
  const expected = sign(bits[1]);
  const a = Buffer.from(expected); const b = Buffer.from(bits[2]);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  const id = Number(Buffer.from(bits[1], 'base64url').toString('utf8'));
  return Number.isFinite(id) && id > 0 ? id : null;
}
app.use((req, res, next) => {
  const state = { userId: readUserId(req) };
  req.session = {
    get userId() { return state.userId; },
    set userId(value) {
      state.userId = value;
      if (value) {
        const payload = Buffer.from(String(value)).toString('base64url');
        res.cookie(SESSION_COOKIE, `1.${payload}.${sign(payload)}`, {
          httpOnly: true, sameSite: 'lax', secure: !!process.env.VERCEL,
          maxAge: 1000 * 60 * 60 * 24 * 14, path: '/',
        });
      } else res.clearCookie(SESSION_COOKIE, { path: '/' });
    },
    destroy(cb) { state.userId = null; res.clearCookie(SESSION_COOKIE, { path: '/' }); if (cb) cb(); },
  };
  next();
});
app.use(loadUser);

app.use('/uploads', express.static(path.join(ROOT, 'uploads'), { fallthrough: true, index: false }));
app.use(express.static(PUBLIC_DIR, { index: false }));

app.get('/api/session', (req, res) => res.json({ user: publicUser(req.user) }));
app.get('/api/health', (_req, res) => res.json({ ok: true, app: 'Soundwave', phase: 1, drive: !!(require('./config').DRIVE_ENABLED) }));
app.get('/api/config', (_req, res) => res.json({
  drive: !!(require('./config').DRIVE_ENABLED),
  uploadMode: process.env.VERCEL ? 'direct' : 'server',
}));

app.get('/api/media/:id', (req, res) => {
  res.redirect(302, `https://drive.google.com/uc?export=view&id=${encodeURIComponent(req.params.id)}`);
});

app.use('/api/auth', require('./routes/auth'));
app.use('/api/invites', require('./routes/invites'));
app.use('/api/uploads', require('./routes/uploads'));
app.use('/api/releases', require('./routes/releases'));
app.use('/api/admin', require('./routes/admin'));

app.use('/api', (_req, res) => res.status(404).json({ error: 'API endpoint not found.' }));
app.get('*', (_req, res) => res.sendFile(path.join(PUBLIC_DIR, 'index.html')));

app.use((err, req, res, _next) => {
  console.error('[Soundwave error]', err && err.message);
  if (req.path && req.path.startsWith('/api/')) {
    return res.status(err.status || 400).json({ error: err.message || 'Request failed.' });
  }
  res.status(500).send('Something went wrong.');
});

if (require.main === module && !process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`\n  Soundwave is running at http://localhost:${PORT}`);
    console.log('  Database: SQLite (local) or DATABASE_URL');
    console.log('  Uploads:  ./uploads/{artwork,audio,video}\n');
  });
}

module.exports = app;
