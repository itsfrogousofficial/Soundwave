'use strict';
const express = require('express');
const cfg = require('../config');
const drive = require('../lib/drive');
const { requireAuth, requireApproved } = require('../lib/middleware');

const router = express.Router();
router.use(requireAuth, requireApproved);

// Creates a Google Drive resumable upload URL. The browser then PUTs the file
// straight to Google, so large WAV/MP4 files never touch the web server.
router.post('/session', async (req, res) => {
  if (!cfg.DRIVE_ENABLED) return res.status(400).json({ error: 'Google Drive is not configured.' });
  const { name, mimeType, size, album, kind } = req.body || {};
  if (!name || !mimeType || !Number(size)) return res.status(400).json({ error: 'Missing upload details.' });
  const folderKind = ['artwork', 'audio', 'video'].includes(kind) ? kind : 'audio';
  try {
    const folder = await drive.releaseFolder(album || 'Untitled release');
    const sub = await drive.subFolder(folder, folderKind);
    const access = await drive.oauth().getAccessToken();
    const token = access.token || access.access_token;
    const response = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': mimeType,
        'X-Upload-Content-Length': String(size),
      },
      body: JSON.stringify({ name: String(name), parents: [sub] }),
    });
    if (!response.ok) {
      const text = await response.text();
      return res.status(502).json({ error: 'Could not start the Drive upload: ' + text.slice(0, 200) });
    }
    const uploadUrl = response.headers.get('location');
    if (!uploadUrl) return res.status(502).json({ error: 'Google did not return an upload URL.' });
    res.json({ uploadUrl });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Upload session failed.' });
  }
});

module.exports = router;
