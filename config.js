'use strict';
const path = require('path');
const fs = require('fs');

const ROOT = __dirname;

const UPLOADS = {
  artwork: path.join(ROOT, 'uploads', 'artwork'),
  audio: path.join(ROOT, 'uploads', 'audio'),
  video: path.join(ROOT, 'uploads', 'video'),
};

// Auto-create required folders on first run.
fs.mkdirSync(path.join(ROOT, 'data'), { recursive: true });
Object.values(UPLOADS).forEach((dir) => fs.mkdirSync(dir, { recursive: true }));

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || '';
const GOOGLE_REFRESH_TOKEN = process.env.GOOGLE_REFRESH_TOKEN || '';
const DRIVE_ENABLED = !!(GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET && GOOGLE_REFRESH_TOKEN);

module.exports = {
  PORT: Number(process.env.PORT) || 3000,
  SESSION_SECRET: process.env.SESSION_SECRET || 'soundwave-phase1-dev-secret-change-me',
  ROOT,
  UPLOADS,
  PUBLIC_DIR: path.join(ROOT, 'public'),
  DB_PATH: process.env.DB_PATH || path.join(ROOT, 'data', 'soundwave.db'),
  DATABASE_URL: String(process.env.DATABASE_URL || '').replace(/^["']|["']$/g, '').trim(),
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
  GOOGLE_REFRESH_TOKEN,
  GOOGLE_REDIRECT_URI: process.env.GOOGLE_REDIRECT_URI || 'http://localhost:3000/oauth2callback',
  DRIVE_ENABLED,
  DRIVE_ROOT_FOLDER: process.env.DRIVE_ROOT_FOLDER || 'Soundwave',
  DRIVE_PUBLIC_LINKS: process.env.DRIVE_PUBLIC_LINKS !== 'false',
  // When Drive is enabled, cap each upload lower to protect the small host's RAM.
  MAX_FILE_SIZE: (Number(process.env.MAX_UPLOAD_MB) || (DRIVE_ENABLED ? 120 : 300)) * 1024 * 1024,
};
