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

module.exports = {
  PORT: Number(process.env.PORT) || 3000,
  SESSION_SECRET: process.env.SESSION_SECRET || 'soundwave-phase1-dev-secret-change-me',
  ROOT,
  UPLOADS,
  PUBLIC_DIR: path.join(ROOT, 'public'),
  DB_PATH: path.join(ROOT, 'data', 'soundwave.db'),
  MAX_FILE_SIZE: 300 * 1024 * 1024, // 300 MB (high-res WAV / MP4 masters)
};
