'use strict';
const express = require('express');
const fs = require('fs');
const path = require('path');
const db = require('../db');
const { ROOT } = require('../config');
const { requireAuth, requireAdmin, publicUser } = require('../lib/middleware');
const { deleteDisk, removeStoredFile, safeJson, summary } = require('./releases');

const router = express.Router();
router.use(requireAuth, requireAdmin);

const VALID_STATUS = ['draft', 'processing', 'accepted', 'deleted'];

router.get('/stats', async (_req, res) => {
  try {
    const users = await db.q('SELECT status, COUNT(*) AS n FROM users GROUP BY status');
    const releases = await db.q('SELECT status, COUNT(*) AS n FROM releases GROUP BY status');
    const counts = { pending: 0, approved: 0, rejected: 0, draft: 0, processing: 0, accepted: 0, deleted: 0 };
    users.forEach((r) => { counts[r.status] = Number(r.n); });
    releases.forEach((r) => { counts[r.status] = Number(r.n); });
    const totalUserRow = await db.qOne('SELECT COUNT(*) AS n FROM users');
    const totalReleaseRow = await db.qOne('SELECT COUNT(*) AS n FROM releases');
    res.json({ counts, totalUsers: Number(totalUserRow.n), totalReleases: Number(totalReleaseRow.n) });
  } catch (err) {
    res.status(500).json({ error: 'Could not load stats: ' + err.message });
  }
});

router.get('/users', async (req, res) => {
  try {
    const status = String(req.query.status || 'all');
    let rows;
    if (status === 'all') {
      rows = await db.q('SELECT * FROM users ORDER BY (status = \'pending\') DESC, id DESC');
    } else {
      rows = await db.q('SELECT * FROM users WHERE status = ? ORDER BY id DESC', [status]);
    }
    res.json({ users: rows.map(publicUser) });
  } catch (err) {
    res.status(500).json({ error: 'Could not load users: ' + err.message });
  }
});

router.post('/users/:id/verify', async (req, res) => {
  try {
    const status = String((req.body || {}).status || '');
    if (!['approved', 'rejected', 'pending'].includes(status)) return res.status(400).json({ error: 'Invalid verification status.' });
    const info = await db.qRun('UPDATE users SET status = ? WHERE id = ?', [status, req.params.id]);
    if (!info.changes) return res.status(404).json({ error: 'Member not found.' });
    const user = await db.qOne('SELECT * FROM users WHERE id = ?', [req.params.id]);
    res.json({ user: publicUser(user) });
  } catch (err) {
    res.status(500).json({ error: 'Could not update member: ' + err.message });
  }
});

router.get('/releases', async (req, res) => {
  try {
    const status = String(req.query.status || 'all');
    const rows = status === 'all'
      ? await db.q('SELECT r.*, u.artist_name AS artist_name, u.email AS email FROM releases r JOIN users u ON u.id = r.user_id ORDER BY r.updated_at DESC, r.id DESC')
      : await db.q('SELECT r.*, u.artist_name AS artist_name, u.email AS email FROM releases r JOIN users u ON u.id = r.user_id WHERE r.status = ? ORDER BY r.updated_at DESC, r.id DESC', [status]);
    res.json({ releases: rows.map((r) => ({ ...summary(r, r.artist_name), email: r.email })) });
  } catch (err) {
    res.status(500).json({ error: 'Could not load releases: ' + err.message });
  }
});

router.get('/releases/:id', async (req, res) => {
  try {
    const row = await db.qOne(`SELECT r.*, u.artist_name AS artist_name, u.email AS email, u.spotify_artist_link AS spotify_artist_link
      FROM releases r JOIN users u ON u.id = r.user_id WHERE r.id = ?`, [req.params.id]);
    if (!row) return res.status(404).json({ error: 'Release not found.' });
    const files = await db.q('SELECT id, kind, field, path, original_name, mime, size, created_at FROM files WHERE release_id = ? ORDER BY id', [row.id]);
    res.json({
      release: {
        ...summary(row, row.artist_name),
        email: row.email,
        spotifyArtistLink: row.spotify_artist_link,
        data: safeJson(row.data),
      },
      files,
    });
  } catch (err) {
    res.status(500).json({ error: 'Could not load release: ' + err.message });
  }
});

router.post('/releases/:id/status', async (req, res) => {
  try {
    const status = String((req.body || {}).status || '');
    if (!VALID_STATUS.includes(status)) return res.status(400).json({ error: 'Invalid status.' });
    const info = await db.qRun('UPDATE releases SET status = ?, updated_at = datetime(\'now\') WHERE id = ?', [status, req.params.id]);
    if (!info.changes) return res.status(404).json({ error: 'Release not found.' });
    res.json({ ok: true, status });
  } catch (err) {
    res.status(500).json({ error: 'Could not update status: ' + err.message });
  }
});

router.post('/releases/:id/clear-media', async (req, res) => {
  try {
    const row = await db.qOne('SELECT * FROM releases WHERE id = ?', [req.params.id]);
    if (!row) return res.status(404).json({ error: 'Release not found.' });
    const files = await db.q('SELECT id, path FROM files WHERE release_id = ?', [row.id]);
    await Promise.all(files.map((f) => removeStoredFile(f.path)));
    await db.qRun('DELETE FROM files WHERE release_id = ?', [row.id]);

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
    await db.qRun('UPDATE releases SET data = ?, updated_at = datetime(\'now\') WHERE id = ?', [JSON.stringify(data), row.id]);
    res.json({ ok: true, removed: files.length });
  } catch (err) {
    res.status(500).json({ error: 'Could not clear media: ' + err.message });
  }
});

router.get('/files/:id/download', async (req, res) => {
  try {
    const file = await db.qOne('SELECT * FROM files WHERE id = ?', [req.params.id]);
    if (!file) return res.status(404).json({ error: 'File not found.' });
    if (file.path && file.path.startsWith('drive://')) {
      const id = encodeURIComponent(file.path.slice(8));
      return res.redirect(`https://drive.google.com/uc?export=download&id=${id}`);
    }
    const full = path.join(ROOT, file.path.replace(/^\//, ''));
    if (!fs.existsSync(full)) return res.status(404).json({ error: 'File is missing on disk.' });
    res.download(full, file.original_name);
  } catch (err) {
    res.status(500).json({ error: 'Could not download file: ' + err.message });
  }
});

module.exports = router;
