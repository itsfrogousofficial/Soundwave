'use strict';
const express = require('express');
const fs = require('fs');
const path = require('path');
const db = require('../db');
const { ROOT } = require('../config');
const { requireAuth, requireAdmin, publicUser } = require('../middleware');
const { deleteDisk, removeStoredFile, safeJson, summary } = require('./releases');

const router = express.Router();
router.use(requireAuth, requireAdmin);

const VALID_STATUS = ['draft', 'processing', 'accepted', 'deleted'];

router.get('/stats', (_req, res) => {
  const users = db.prepare('SELECT status, COUNT(*) AS n FROM users GROUP BY status').all();
  const releases = db.prepare('SELECT status, COUNT(*) AS n FROM releases GROUP BY status').all();
  const counts = { pending: 0, approved: 0, rejected: 0, draft: 0, processing: 0, accepted: 0, deleted: 0 };
  users.forEach((r) => { counts[r.status] = r.n; });
  releases.forEach((r) => { counts[r.status] = r.n; });
  res.json({ counts, totalUsers: db.prepare('SELECT COUNT(*) AS n FROM users').get().n, totalReleases: db.prepare('SELECT COUNT(*) AS n FROM releases').get().n });
});

router.get('/users', (req, res) => {
  const status = String(req.query.status || 'all');
  let rows;
  if (status === 'all') {
    rows = db.prepare('SELECT * FROM users ORDER BY (status = \'pending\') DESC, id DESC').all();
  } else {
    rows = db.prepare('SELECT * FROM users WHERE status = ? ORDER BY id DESC').all(status);
  }
  res.json({ users: rows.map(publicUser) });
});

router.post('/users/:id/verify', (req, res) => {
  const status = String((req.body || {}).status || '');
  if (!['approved', 'rejected', 'pending'].includes(status)) return res.status(400).json({ error: 'Invalid verification status.' });
  const info = db.prepare('UPDATE users SET status = ? WHERE id = ?').run(status, req.params.id);
  if (!info.changes) return res.status(404).json({ error: 'Member not found.' });
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  res.json({ user: publicUser(user) });
});

router.get('/releases', (req, res) => {
  const status = String(req.query.status || 'all');
  const rows = status === 'all'
    ? db.prepare('SELECT r.*, u.artist_name AS artist_name, u.email AS email FROM releases r JOIN users u ON u.id = r.user_id ORDER BY r.updated_at DESC, r.id DESC').all()
    : db.prepare('SELECT r.*, u.artist_name AS artist_name, u.email AS email FROM releases r JOIN users u ON u.id = r.user_id WHERE r.status = ? ORDER BY r.updated_at DESC, r.id DESC').all(status);
  res.json({ releases: rows.map((r) => ({ ...summary(r, r.artist_name), email: r.email })) });
});

router.get('/releases/:id', (req, res) => {
  const row = db.prepare(`SELECT r.*, u.artist_name AS artist_name, u.email AS email, u.spotify_artist_link AS spotify_artist_link
    FROM releases r JOIN users u ON u.id = r.user_id WHERE r.id = ?`).get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Release not found.' });
  const files = db.prepare('SELECT id, kind, field, path, original_name, mime, size, created_at FROM files WHERE release_id = ? ORDER BY id').all(row.id);
  res.json({
    release: {
      ...summary(row, row.artist_name),
      email: row.email,
      spotifyArtistLink: row.spotify_artist_link,
      data: safeJson(row.data),
    },
    files,
  });
});

router.post('/releases/:id/status', (req, res) => {
  const status = String((req.body || {}).status || '');
  if (!VALID_STATUS.includes(status)) return res.status(400).json({ error: 'Invalid status.' });
  const info = db.prepare('UPDATE releases SET status = ?, updated_at = datetime(\'now\') WHERE id = ?').run(status, req.params.id);
  if (!info.changes) return res.status(404).json({ error: 'Release not found.' });
  res.json({ ok: true, status });
});

router.post('/releases/:id/clear-media', async (req, res) => {
  const row = db.prepare('SELECT * FROM releases WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Release not found.' });
  const files = db.prepare('SELECT id, path FROM files WHERE release_id = ?').all(row.id);
  await Promise.all(files.map((f) => removeStoredFile(f.path)));
  db.prepare('DELETE FROM files WHERE release_id = ?').run(row.id);

  // Strip media references but keep all metadata intact.
  const data = safeJson(row.data);
  if (data.details) {
    delete data.details.artworkPath;
    delete data.details.artworkName;
  }
  (data.tracks || []).forEach((t) => {
    delete t.audioPath; delete t.audioName;
    delete t.videoPath; delete t.videoName;
  });
  db.prepare('UPDATE releases SET data = ?, updated_at = datetime(\'now\') WHERE id = ?').run(JSON.stringify(data), row.id);
  res.json({ ok: true, removed: files.length });
});

router.get('/files/:id/download', (req, res) => {
  const file = db.prepare('SELECT * FROM files WHERE id = ?').get(req.params.id);
  if (!file) return res.status(404).json({ error: 'File not found.' });
  if (file.path && file.path.startsWith('drive://')) {
    const id = encodeURIComponent(file.path.slice(8));
    return res.redirect(`https://drive.google.com/uc?export=download&id=${id}`);
  }
  const full = path.join(ROOT, file.path.replace(/^\//, ''));
  if (!fs.existsSync(full)) return res.status(404).json({ error: 'File is missing on disk.' });
  res.download(full, file.original_name);
});

module.exports = router;
