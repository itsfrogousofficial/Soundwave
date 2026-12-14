'use strict';
const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const db = require('../db');
const { UPLOADS, MAX_FILE_SIZE } = require('../config');
const { requireAuth, requireApproved } = require('../middleware');

const router = express.Router();
router.use(requireAuth, requireApproved);

function kindForField(field) {
  if (field === 'artwork') return 'artwork';
  if (/^audio/.test(field)) return 'audio';
  if (/^video/.test(field)) return 'video';
  return null;
}

const storage = multer.diskStorage({
  destination(req, file, cb) {
    const kind = kindForField(file.fieldname);
    cb(null, kind ? UPLOADS[kind] : UPLOADS.audio);
  },
  filename(req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase().slice(0, 10);
    cb(null, `${Date.now()}-${crypto.randomUUID()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE, files: 60 },
  fileFilter(req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase();
    const kind = kindForField(file.fieldname);
    let ok = false;
    if (kind === 'artwork') ok = ['.jpg', '.jpeg', '.png'].includes(ext);
    else if (kind === 'audio') ok = ['.wav', '.flac'].includes(ext);
    else if (kind === 'video') ok = ['.mp4', '.mov'].includes(ext);
    if (!ok) return cb(new Error(`Unsupported file type for ${file.fieldname}: ${ext || '(none)'}`));
    cb(null, true);
  },
});

function safeJson(raw) {
  try { return raw ? JSON.parse(raw) : {}; } catch { return {}; }
}

function deleteDisk(publicPath) {
  try {
    if (!publicPath || !publicPath.startsWith('/uploads/')) return;
    const full = path.join(require('../config').ROOT, publicPath.replace(/^\//, ''));
    if (fs.existsSync(full)) fs.unlinkSync(full);
  } catch { /* ignore cleanup errors */ }
}

function summary(row, artistName) {
  const data = safeJson(row.data);
  return {
    id: row.id,
    source: row.source,
    status: row.status,
    title: (data.details && data.details.releaseTitle) || 'Untitled release',
    artistName: artistName || '',
    trackCount: Array.isArray(data.tracks) ? data.tracks.length : 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function persistFiles(releaseId, userId, data, files) {
  for (const f of files) {
    const kind = kindForField(f.fieldname);
    if (!kind) continue;

    // Replace any prior upload for the same field on this release.
    const prev = db.prepare('SELECT id, path FROM files WHERE release_id = ? AND field = ?').get(releaseId, f.fieldname);
    if (prev) {
      deleteDisk(prev.path);
      db.prepare('DELETE FROM files WHERE id = ?').run(prev.id);
    }

    const publicPath = `/uploads/${kind}/${f.filename}`;
    if (f.fieldname === 'artwork') {
      data.details = data.details || {};
      data.details.artworkPath = publicPath;
      data.details.artworkName = f.originalname;
    } else {
      const m = f.fieldname.match(/^(audio|video)_(.+)$/);
      if (m) {
        const tempId = m[2];
        const track = (data.tracks || []).find((t) => t.tempId === tempId);
        if (track) {
          if (m[1] === 'audio') {
            track.audioPath = publicPath;
            track.audioName = f.originalname;
          } else {
            track.videoPath = publicPath;
            track.videoName = f.originalname;
          }
        }
      }
    }

    db.prepare(`INSERT INTO files (release_id, user_id, kind, field, path, original_name, mime, size)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(releaseId, userId, kind, f.fieldname, publicPath, f.originalname, f.mimetype || '', f.size || 0);
  }
}

router.get('/', (req, res) => {
  const rows = db.prepare(`
    SELECT r.*, u.artist_name AS artist_name
    FROM releases r JOIN users u ON u.id = r.user_id
    WHERE r.user_id = ? ORDER BY r.updated_at DESC, r.id DESC
  `).all(req.user.id);
  res.json({ releases: rows.map((r) => summary(r, r.artist_name)) });
});

router.get('/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM releases WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!row) return res.status(404).json({ error: 'Release not found.' });
  const files = db.prepare('SELECT id, kind, field, path, original_name, size FROM files WHERE release_id = ? ORDER BY id').all(row.id);
  res.json({ release: { ...summary(row, req.user.artist_name), data: safeJson(row.data) }, files });
});

router.post('/', upload.any(), (req, res) => {
  let data;
  try { data = JSON.parse(String(req.body.data || '{}')); }
  catch { return res.status(400).json({ error: 'Invalid release data payload.' }); }

  delete data.source;
  delete data.import;
  const submit = String(req.body.submit || '') === 'true';
  const status = submit ? 'processing' : 'draft';

  const info = db.prepare("INSERT INTO releases (user_id, source, status, data) VALUES (?, 'new', ?, ?)")
    .run(req.user.id, status, JSON.stringify(data));
  const releaseId = Number(info.lastInsertRowid);

  try { persistFiles(releaseId, req.user.id, data, req.files || []); }
  catch (err) { return res.status(500).json({ error: 'File save failed: ' + err.message }); }

  db.prepare('UPDATE releases SET data = ?, updated_at = datetime(\'now\') WHERE id = ?').run(JSON.stringify(data), releaseId);
  const row = db.prepare('SELECT * FROM releases WHERE id = ?').get(releaseId);
  res.status(201).json({ release: { ...summary(row, req.user.artist_name), data } });
});

router.post('/:id/save', upload.any(), (req, res) => {
  const row = db.prepare('SELECT * FROM releases WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!row) return res.status(404).json({ error: 'Release not found.' });
  if (row.status === 'accepted' || row.status === 'deleted') {
    return res.status(409).json({ error: 'This release is locked and can no longer be edited.' });
  }

  let data;
  try { data = JSON.parse(String(req.body.data || '{}')); }
  catch { return res.status(400).json({ error: 'Invalid release data payload.' }); }
  delete data.source;
  delete data.import;

  const submit = String(req.body.submit || '') === 'true';
  const status = submit ? 'processing' : (row.status === 'draft' ? 'draft' : row.status);

  try { persistFiles(row.id, req.user.id, data, req.files || []); }
  catch (err) { return res.status(500).json({ error: 'File save failed: ' + err.message }); }

  db.prepare('UPDATE releases SET status = ?, data = ?, updated_at = datetime(\'now\') WHERE id = ?')
    .run(status, JSON.stringify(data), row.id);
  const updated = db.prepare('SELECT * FROM releases WHERE id = ?').get(row.id);
  res.json({ release: { ...summary(updated, req.user.artist_name), data } });
});

router.delete('/:id', (req, res) => {
  const info = db.prepare("UPDATE releases SET status = 'deleted', updated_at = datetime('now') WHERE id = ? AND user_id = ?")
    .run(req.params.id, req.user.id);
  if (!info.changes) return res.status(404).json({ error: 'Release not found.' });
  res.json({ ok: true });
});

module.exports = router;
module.exports.kindForField = kindForField;
module.exports.deleteDisk = deleteDisk;
module.exports.safeJson = safeJson;
module.exports.summary = summary;
