'use strict';
const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const db = require('../db');
const cfg = require('../config');
const { UPLOADS, MAX_FILE_SIZE } = cfg;
const drive = require('../lib/drive');
const { requireAuth, requireApproved } = require('../lib/middleware');

const router = express.Router();
router.use(requireAuth, requireApproved);

function kindForField(field) {
  if (field === 'artwork') return 'artwork';
  if (/^audio/.test(field)) return 'audio';
  if (/^video/.test(field)) return 'video';
  return null;
}

const diskStorage = multer.diskStorage({
  destination(req, file, cb) {
    const kind = kindForField(file.fieldname);
    cb(null, kind ? UPLOADS[kind] : UPLOADS.audio);
  },
  filename(req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase().slice(0, 10);
    cb(null, `${Date.now()}-${crypto.randomUUID()}${ext}`);
  },
});

// On Render there is no persistent disk: keep files in memory just long enough
// to stream them into Google Drive, then discard them.
const storage = cfg.DRIVE_ENABLED ? multer.memoryStorage() : diskStorage;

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
    const full = path.join(cfg.ROOT, publicPath.replace(/^\//, ''));
    if (fs.existsSync(full)) fs.unlinkSync(full);
  } catch { /* ignore cleanup errors */ }
}

async function removeStoredFile(publicPath) {
  if (!publicPath) return;
  if (publicPath.startsWith('drive://')) {
    if (cfg.DRIVE_ENABLED) await drive.removeFile(publicPath.slice(8));
  } else deleteDisk(publicPath);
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

function manifestText(data, releaseId) {
  const det = data.details || {}; const s = data.settings || {}; const c = data.check || {};
  return [
    `SOUNDWAVE RELEASE — ${det.releaseTitle || 'Untitled release'}`,
    `Release ID: ${releaseId}`,
    `Label: ${det.label || '—'} | Language: ${det.titleLanguage || '—'}`,
    `Genre: ${[det.primaryGenre, det.subGenre].filter((x) => x && x !== '—').join(' / ') || '—'}`,
    `Previously released: ${det.previouslyReleased ? `Yes (${det.originalReleaseDate || 'date TBD'}, UPC ${det.existingUpc || '—'})` : 'No'}`,
    `Cover art: ${det.artworkName || '—'}`,
    `Platforms: ${(s.platforms || []).join(', ') || '—'}`,
    `Countries: ${s.countries || 'All'}`,
    `Release date: ${s.releaseDateMode === 'exact' ? `${s.releaseDate || ''} ${s.releaseTime || ''}` : 'As soon as possible'}`,
    `AI used: ${c.aiUsed || '—'} | Rights confirmed: ${c.rightsConfirmed ? 'Yes' : 'No'}`,
    '',
    'TRACKLIST & CREDITS',
    ...(data.tracks || []).map((t, i) => [
      `${i + 1}. ${t.title || 'Untitled'} | ISRC: ${t.isrc || 'auto'} | Explicit: ${t.explicit || '—'} | Vocals: ${t.hasVocals ? 'Yes' : 'No'}`,
      `   Audio: ${t.audioName || '—'} | Video: ${t.videoName || '—'}`,
      `   Artists: ${(t.artists || []).map((a) => `${a.name} (${a.role})`).join(', ') || '—'}`,
      `   Songwriters: ${(t.songwriters || []).map((a) => `${a.name} (${a.role})`).join(', ') || '—'}`,
      `   Contributors: ${(t.contributors || []).map((a) => `${a.name} — ${a.role}${a.instruments && a.instruments.length ? ` [${a.instruments.join(', ')}]` : ''}`).join('; ') || '—'}`,
      `   Royalty splits: ${(t.splits || []).map((sp) => `${sp.email} ${sp.percentage}%`).join(', ') || '—'}`,
    ].join('\n')),
    '',
    'FILES IN THIS FOLDER',
    `audio/  video/  artwork/  manifest.txt  metadata.json`,
  ].join('\n');
}

async function syncManifest(releaseId, data) {
  if (!cfg.DRIVE_ENABLED) return;
  try {
    const folderId = await drive.releaseFolder(data.details && data.details.releaseTitle);
    await drive.writeText('metadata.json', JSON.stringify({ releaseId, ...data }, null, 2), folderId);
    await drive.writeText('manifest.txt', manifestText(data, releaseId), folderId);
  } catch (err) {
    console.error('[Drive manifest]', err.message);
  }
}

async function persistFiles(releaseId, userId, data, files, driveFiles) {
  const entries = [];
  for (const f of files || []) {
    entries.push({
      field: f.fieldname, kind: kindForField(f.fieldname), name: f.originalname,
      mime: f.mimetype || '', size: f.size || 0, filename: f.filename,
      buffer: f.buffer, path: null,
    });
  }
  // Files uploaded directly to Drive by the browser (serverless mode).
  for (const [field, info] of Object.entries(driveFiles || {})) {
    if (!info || !info.id) continue;
    entries.push({
      field, kind: kindForField(field), name: info.name || 'file',
      mime: info.mime || '', size: info.size || 0, buffer: null,
      path: `drive://${info.id}`,
    });
  }
  if (!entries.length) return;

  let folderId = null;
  if (cfg.DRIVE_ENABLED && entries.some((e) => !e.path)) {
    folderId = await drive.releaseFolder(data.details && data.details.releaseTitle);
  }

  for (const f of entries) {
    if (!f.kind) continue;

    // Replace any prior upload for the same field on this release.
    const prev = await db.qOne('SELECT id, path FROM files WHERE release_id = ? AND field = ?', [releaseId, f.field]);
    if (prev) {
      await removeStoredFile(prev.path);
      await db.qRun('DELETE FROM files WHERE id = ?', [prev.id]);
    }

    let publicPath = f.path;
    if (!publicPath) {
      if (cfg.DRIVE_ENABLED) {
        const subId = await drive.subFolder(folderId, f.kind === 'artwork' ? 'artwork' : f.kind);
        const uploaded = await drive.uploadBuffer(f.buffer, f.name, f.mime, subId);
        publicPath = `drive://${uploaded.id}`;
      } else {
        publicPath = `/uploads/${f.kind}/${f.filename}`;
      }
    }

    if (f.field === 'artwork') {
      data.details = data.details || {};
      data.details.artworkPath = publicPath;
      data.details.artworkName = f.name;
    } else {
      const m = f.field.match(/^(audio|video)_(.+)$/);
      if (m) {
        const track = (data.tracks || []).find((t) => t.tempId === m[2]);
        if (track) {
          if (m[1] === 'audio') {
            track.audioPath = publicPath;
            track.audioName = f.name;
          } else {
            track.videoPath = publicPath;
            track.videoName = f.name;
          }
        }
      }
    }

    await db.qRun(`INSERT INTO files (release_id, user_id, kind, field, path, original_name, mime, size)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [releaseId, userId, f.kind, f.field, publicPath, f.name, f.mime, f.size]);
  }
}

router.get('/', async (req, res) => {
  try {
    const rows = await db.q(`
      SELECT r.*, u.artist_name AS artist_name
      FROM releases r JOIN users u ON u.id = r.user_id
      WHERE r.user_id = ? ORDER BY r.updated_at DESC, r.id DESC
    `, [req.user.id]);
    res.json({ releases: rows.map((r) => summary(r, r.artist_name)) });
  } catch (err) {
    res.status(500).json({ error: 'Could not load releases: ' + err.message });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const row = await db.qOne('SELECT * FROM releases WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
    if (!row) return res.status(404).json({ error: 'Release not found.' });
    const files = await db.q('SELECT id, kind, field, path, original_name, size FROM files WHERE release_id = ? ORDER BY id', [row.id]);
    res.json({ release: { ...summary(row, req.user.artist_name), data: safeJson(row.data) }, files });
  } catch (err) {
    res.status(500).json({ error: 'Could not load release: ' + err.message });
  }
});

router.post('/', upload.any(), async (req, res) => {
  try {
    let data;
    try { data = JSON.parse(String(req.body.data || '{}')); }
    catch { return res.status(400).json({ error: 'Invalid release data payload.' }); }

    delete data.source;
    delete data.import;
    const submit = String(req.body.submit || '') === 'true';
    const status = submit ? 'processing' : 'draft';

    const inserted = await db.q("INSERT INTO releases (user_id, source, status, data) VALUES (?, 'new', ?, ?) RETURNING id",
      [req.user.id, status, JSON.stringify(data)]);
    const releaseId = Number(inserted[0].id);

    let driveFiles = {};
    try { driveFiles = JSON.parse(String(req.body.driveFiles || '{}')) || {}; } catch { /* ignore */ }
    try { await persistFiles(releaseId, req.user.id, data, req.files || [], driveFiles); }
    catch (err) { return res.status(500).json({ error: 'File save failed: ' + err.message }); }

    await db.qRun('UPDATE releases SET data = ?, updated_at = datetime(\'now\') WHERE id = ?', [JSON.stringify(data), releaseId]);
    await syncManifest(releaseId, data);
    const row = await db.qOne('SELECT * FROM releases WHERE id = ?', [releaseId]);
    res.status(201).json({ release: { ...summary(row, req.user.artist_name), data } });
  } catch (err) {
    res.status(500).json({ error: 'Could not save release: ' + err.message });
  }
});

router.post('/:id/save', upload.any(), async (req, res) => {
  try {
    const row = await db.qOne('SELECT * FROM releases WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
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

    let driveFiles = {};
    try { driveFiles = JSON.parse(String(req.body.driveFiles || '{}')) || {}; } catch { /* ignore */ }
    try { await persistFiles(row.id, req.user.id, data, req.files || [], driveFiles); }
    catch (err) { return res.status(500).json({ error: 'File save failed: ' + err.message }); }

    await db.qRun('UPDATE releases SET status = ?, data = ?, updated_at = datetime(\'now\') WHERE id = ?',
      [status, JSON.stringify(data), row.id]);
    await syncManifest(row.id, data);
    const updated = await db.qOne('SELECT * FROM releases WHERE id = ?', [row.id]);
    res.json({ release: { ...summary(updated, req.user.artist_name), data } });
  } catch (err) {
    res.status(500).json({ error: 'Could not save release: ' + err.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const info = await db.qRun("UPDATE releases SET status = 'deleted', updated_at = datetime('now') WHERE id = ? AND user_id = ?",
      [req.params.id, req.user.id]);
    if (!info.changes) return res.status(404).json({ error: 'Release not found.' });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Could not delete release: ' + err.message });
  }
});

module.exports = router;
module.exports.kindForField = kindForField;
module.exports.deleteDisk = deleteDisk;
module.exports.removeStoredFile = removeStoredFile;
module.exports.safeJson = safeJson;
module.exports.summary = summary;
