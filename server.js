'use strict';
const express = require('express');
const session = require('express-session');
const path = require('path');
const { PORT, SESSION_SECRET, PUBLIC_DIR, ROOT } = require('./config');
const { loadUser, publicUser } = require('./middleware');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));
app.use(session({
  name: 'soundwave.sid',
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', maxAge: 1000 * 60 * 60 * 24 * 14 },
}));
app.use(loadUser);

app.use('/uploads', express.static(path.join(ROOT, 'uploads'), { fallthrough: true, index: false }));
app.use(express.static(PUBLIC_DIR, { index: false }));

// Session + health endpoints
app.get('/api/session', (req, res) => res.json({ user: publicUser(req.user) }));
app.get('/api/health', (_req, res) => res.json({ ok: true, app: 'Soundwave', phase: 1, drive: !!(require('./config').DRIVE_ENABLED) }));

// Public preview redirect for media stored in Google Drive.
app.get('/api/media/:id', (req, res) => {
  res.redirect(302, `https://drive.google.com/uc?export=view&id=${encodeURIComponent(req.params.id)}`);
});

app.use('/api/auth', require('./routes/auth'));
app.use('/api/releases', require('./routes/releases'));
app.use('/api/admin', require('./routes/admin'));

app.use('/api', (_req, res) => res.status(404).json({ error: 'API endpoint not found.' }));

// SPA fallback: any non-API GET serves the app shell.
app.get('*', (_req, res) => res.sendFile(path.join(PUBLIC_DIR, 'index.html')));

// Multer / body errors -> JSON for API callers.
app.use((err, req, res, _next) => {
  console.error('[Soundwave error]', err && err.message);
  if (req.path && req.path.startsWith('/api/')) {
    return res.status(err.status || 400).json({ error: err.message || 'Request failed.' });
  }
  res.status(500).send('Something went wrong.');
});

app.listen(PORT, () => {
  console.log(`\n  Soundwave is running at http://localhost:${PORT}`);
  console.log('  Database: ./data/soundwave.db');
  console.log('  Uploads:  ./uploads/{artwork,audio,video}\n');
});
