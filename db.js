'use strict';

// Two backends, one async API:
//   - local dev: better-sqlite3 at ./data/soundwave.db (the original behavior)
//   - hosted (Vercel et al.): node-postgres Pool via DATABASE_URL
// Callers only ever see q() / qOne() / qRun(), so the rest of the app is
// backend-agnostic.

const DATABASE_URL = String(process.env.DATABASE_URL || '').replace(/^["']|["']$/g, '').trim();
const usePostgres = !!DATABASE_URL;

/* ------------------------------------------------------------------ *
 * SQLite (default)
 * ------------------------------------------------------------------ */
let sqlite = null;

if (!usePostgres) {
  const Database = require('better-sqlite3');
  const { DB_PATH } = require('./config');

  sqlite = new Database(DB_PATH);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  sqlite.pragma('busy_timeout = 5000');

  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      artist_name TEXT NOT NULL,
      spotify_artist_link TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
      is_admin INTEGER NOT NULL DEFAULT 0,
      application TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS releases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      source TEXT NOT NULL DEFAULT 'new' CHECK (source IN ('new','import')),
      status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','processing','accepted','deleted')),
      data TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS files (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      release_id INTEGER NOT NULL REFERENCES releases(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('artwork','audio','video')),
      field TEXT NOT NULL DEFAULT '',
      path TEXT NOT NULL,
      original_name TEXT NOT NULL,
      mime TEXT NOT NULL DEFAULT '',
      size INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS invites (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token TEXT NOT NULL UNIQUE,
      locked_email TEXT NOT NULL DEFAULT '',
      created_by INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT NOT NULL,
      used_at TEXT,
      used_by INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_releases_user ON releases(user_id);
    CREATE INDEX IF NOT EXISTS idx_releases_status ON releases(status);
    CREATE INDEX IF NOT EXISTS idx_files_release ON files(release_id);
  `);
}

/* ------------------------------------------------------------------ *
 * Postgres
 * ------------------------------------------------------------------ */
let pool = null;
let initPromise = null;

function getPool() {
  if (!pool) {
    const { Pool } = require('pg');
    const connectionString = DATABASE_URL;
    const config = { connectionString };
    // Hosted providers generally require TLS; local Postgres usually does not.
    if (!/(^|@)(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(connectionString) &&
        !/sslmode=disable/i.test(connectionString)) {
      config.ssl = { rejectUnauthorized: false };
    }
    pool = new Pool(config);
  }
  return pool;
}

const PG_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
     id SERIAL PRIMARY KEY,
     email TEXT NOT NULL UNIQUE,
     password_hash TEXT NOT NULL,
     artist_name TEXT NOT NULL,
     spotify_artist_link TEXT NOT NULL DEFAULT '',
     status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
     is_admin INTEGER NOT NULL DEFAULT 0,
     application TEXT NOT NULL DEFAULT '{}',
     created_at TEXT NOT NULL DEFAULT (now()::text)
   )`,
  `CREATE TABLE IF NOT EXISTS releases (
     id SERIAL PRIMARY KEY,
     user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     source TEXT NOT NULL DEFAULT 'new' CHECK (source IN ('new','import')),
     status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','processing','accepted','deleted')),
     data TEXT NOT NULL DEFAULT '{}',
     created_at TEXT NOT NULL DEFAULT (now()::text),
     updated_at TEXT NOT NULL DEFAULT (now()::text)
   )`,
  `CREATE TABLE IF NOT EXISTS files (
     id SERIAL PRIMARY KEY,
     release_id INTEGER NOT NULL REFERENCES releases(id) ON DELETE CASCADE,
     user_id INTEGER NOT NULL,
     kind TEXT NOT NULL CHECK (kind IN ('artwork','audio','video')),
     field TEXT NOT NULL DEFAULT '',
     path TEXT NOT NULL,
     original_name TEXT NOT NULL,
     mime TEXT NOT NULL DEFAULT '',
     size INTEGER NOT NULL DEFAULT 0,
     created_at TEXT NOT NULL DEFAULT (now()::text)
   )`,
  `CREATE TABLE IF NOT EXISTS invites (
     id SERIAL PRIMARY KEY,
     token TEXT NOT NULL UNIQUE,
     locked_email TEXT NOT NULL DEFAULT '',
     created_by INTEGER NOT NULL,
     created_at TEXT NOT NULL DEFAULT (now()::text),
     expires_at TEXT NOT NULL,
     used_at TEXT,
     used_by INTEGER
   )`,
  'CREATE INDEX IF NOT EXISTS idx_releases_user ON releases(user_id)',
  'CREATE INDEX IF NOT EXISTS idx_releases_status ON releases(status)',
  'CREATE INDEX IF NOT EXISTS idx_files_release ON files(release_id)',
];

// Idempotent: CREATE TABLE/INDEX IF NOT EXISTS never throws when things exist.
async function initSchema() {
  const p = getPool();
  for (const statement of PG_SCHEMA) {
    await p.query(statement);
  }
}

// Add columns introduced after the first release without losing existing data.
async function migrate() {
  if (usePostgres) {
    const p = getPool();
    const res = await p.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'users'");
    if (!res.rows.some((r) => r.column_name === 'application')) {
      await p.query("ALTER TABLE users ADD COLUMN application TEXT NOT NULL DEFAULT '{}'");
    }
  } else {
    const cols = sqlite.prepare('PRAGMA table_info(users)').all();
    if (!cols.some((c) => c.name === 'application')) {
      sqlite.exec("ALTER TABLE users ADD COLUMN application TEXT NOT NULL DEFAULT '{}'");
    }
  }
}

function ensureInit() {
  if (!initPromise) {
    initPromise = (usePostgres ? initSchema() : Promise.resolve())
      .then(migrate)
      .catch((err) => {
        initPromise = null; // allow a later request to retry
        throw err;
      });
  }
  return initPromise;
}

// Translate the SQLite-flavoured SQL used throughout the app to Postgres.
//   datetime('now') -> (now()::text)   (created_at/updated_at are TEXT columns)
//   ?               -> $1, $2, ...
function toPostgres(sql) {
  let n = 0;
  return sql
    .replace(/datetime\(\s*['"]now['"]\s*\)/gi, '(now()::text)')
    .replace(/\?/g, () => `$${++n}`);
}

/* ------------------------------------------------------------------ *
 * Public async API
 * ------------------------------------------------------------------ */

// q(sql, params) -> array of row objects
async function q(sql, params = []) {
  await ensureInit();
  if (usePostgres) {
    const result = await getPool().query(toPostgres(sql), params);
    return result.rows;
  }
  return sqlite.prepare(sql).all(...params);
}

// qOne(sql, params) -> first row or undefined
async function qOne(sql, params = []) {
  await ensureInit();
  if (usePostgres) {
    const result = await getPool().query(toPostgres(sql), params);
    return result.rows[0];
  }
  return sqlite.prepare(sql).get(...params);
}

// qRun(sql, params) -> { changes: <number> }
async function qRun(sql, params = []) {
  await ensureInit();
  if (usePostgres) {
    const result = await getPool().query(toPostgres(sql), params);
    return { changes: result.rowCount == null ? 0 : result.rowCount };
  }
  const info = sqlite.prepare(sql).run(...params);
  return { changes: info.changes };
}

module.exports = { q, qOne, qRun, initSchema };
