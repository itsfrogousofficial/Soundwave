'use strict';
const { Readable } = require('stream');
const { google } = require('googleapis');
const cfg = require('../config');

let client = null;

function enabled() {
  return !!(cfg.GOOGLE_CLIENT_ID && cfg.GOOGLE_CLIENT_SECRET && cfg.GOOGLE_REFRESH_TOKEN);
}

function oauth() {
  const o = new google.auth.OAuth2(cfg.GOOGLE_CLIENT_ID, cfg.GOOGLE_CLIENT_SECRET, cfg.GOOGLE_REDIRECT_URI);
  o.setCredentials({ refresh_token: cfg.GOOGLE_REFRESH_TOKEN });
  return o;
}

function drive() {
  if (!client) client = google.drive({ version: 'v3', auth: oauth() });
  return client;
}

function escapeQuery(value) { return String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'"); }

async function findFolder(name, parentId) {
  const parent = parentId || 'root';
  const q = `mimeType='application/vnd.google-apps.folder' and name='${escapeQuery(name)}' and trashed=false and '${parent}' in parents`;
  const res = await drive().files.list({ q, fields: 'files(id,name)', spaces: 'drive', pageSize: 1 });
  return (res.data.files || [])[0] || null;
}

async function ensureFolder(name, parentId) {
  const existing = await findFolder(name, parentId);
  if (existing) return existing.id;
  const res = await drive().files.create({
    requestBody: {
      name,
      mimeType: 'application/vnd.google-apps.folder',
      parents: [parentId || 'root'],
    },
    fields: 'id,name',
  });
  return res.data.id;
}

async function releaseFolder(title) {
  const root = await ensureFolder(cfg.DRIVE_ROOT_FOLDER || 'Soundwave');
  return ensureFolder(String(title || 'Untitled release').replace(/[\\/]/g, '-'), root);
}

async function subFolder(releaseFolderId, name) { return ensureFolder(name, releaseFolderId); }

async function uploadBuffer(buffer, filename, mimeType, folderId) {
  const res = await drive().files.create({
    requestBody: { name: filename, parents: [folderId] },
    media: { mimeType: mimeType || 'application/octet-stream', body: Readable.from(buffer) },
    fields: 'id,name,webViewLink,webContentLink,thumbnailLink',
  });
  if (cfg.DRIVE_PUBLIC_LINKS) {
    try {
      await drive().permissions.create({ fileId: res.data.id, requestBody: { type: 'anyone', role: 'reader' } });
    } catch (_) { /* sharing is best-effort */ }
  }
  return res.data;
}

async function writeText(filename, content, folderId) {
  // Keep one copy of each manifest file.
  try {
    const q = `name='${escapeQuery(filename)}' and '${folderId}' in parents and trashed=false`;
    const res = await drive().files.list({ q, fields: 'files(id)' });
    for (const f of res.data.files || []) await removeFile(f.id);
  } catch (_) { /* ignore */ }
  return uploadBuffer(Buffer.from(content, 'utf8'), filename, 'text/plain', folderId);
}

async function removeFile(id) {
  if (!id) return;
  try { await drive().files.delete({ fileId: id }); } catch (_) { /* already gone */ }
}

async function accountInfo() {
  const res = await drive().about.get({ fields: 'user(displayName,emailAddress),storageQuota(limit,usage)' });
  return res.data;
}

function publicUrl(pathOrId) {
  if (!pathOrId) return '';
  if (/^https?:\/\//i.test(pathOrId)) return pathOrId;
  const id = String(pathOrId).replace(/^drive:\/\//, '');
  return `https://drive.google.com/uc?export=view&id=${encodeURIComponent(id)}`;
}

module.exports = {
  enabled, drive, oauth, findFolder, ensureFolder, releaseFolder, subFolder,
  uploadBuffer, writeText, removeFile, accountInfo, publicUrl,
};
