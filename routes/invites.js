'use strict';
const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const { requireAuth, requireAdmin } = require('../lib/middleware');

const router = express.Router();
const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;

const MESSAGE = `Hello! You're invited to join Soundwave!

Soundwave is an independent music distributor working towards direct distribution to Spotify and other major streaming platforms. While we're working towards that, releases currently go through a backend distributor.

Here's what Soundwave offers:

- Free music distribution.
- A dedicated release portal.
- Royalty splits.
- Human-verified release submissions.
- Support throughout the release process.

The more artists we have on Soundwave, the better. It'll help demonstrate that there's demand for the service and give us a stronger foundation when approaching platforms about direct distribution.

Interested? Visit our website to find out more and apply for an account!

{link}
- Soundwave`;

function publicBase(req) {
  const host = req.get('host') || 'localhost:3000';
  const proto = (req.get('x-forwarded-proto') || req.protocol || 'https').split(',')[0];
  return `${proto}://${host}`;
}

function makeCode(id, token) { return `${id}-${token}`; }

async function cleanupExpired() {
  await db.qRun('DELETE FROM invites WHERE expires_at <= ?', [new Date().toISOString()]);
}

async function findByCode(code) {
  const raw = String(code || '');
  const m = raw.match(/^(\d+)-([a-f0-9]{6,12})$/i);
  if (!m) return null;
  const row = await db.qOne('SELECT * FROM invites WHERE id = ? AND token = ?', [Number(m[1]), m[2].toLowerCase()]);
  return row || null;
}

function inviteState(row) {
  if (!row) return 'invalid';
  if (row.used_at) return 'used';
  if (Date.parse(row.expires_at) <= Date.now()) return 'expired';
  return 'unused';
}

async function validateForSignup(code, email) {
  const row = await findByCode(code);
  const state = inviteState(row);
  if (state !== 'unused') return { ok: false, reason: state };
  if (row.locked_email && String(email || '').trim().toLowerCase() !== row.locked_email.toLowerCase()) {
    return { ok: false, reason: 'email_mismatch' };
  }
  return { ok: true, row };
}

function messageFor(code, req) {
  return MESSAGE.replace('{link}', `${publicBase(req)}/invite/${code}`);
}

// Public: check an invite before showing the signup form.
router.get('/lookup/:code', async (req, res) => {
  await cleanupExpired();
  const row = await findByCode(req.params.code);
  const state = inviteState(row);
  res.json({
    valid: state === 'unused',
    reason: state === 'unused' ? null : state,
    lockedEmail: state === 'unused' ? (row.locked_email || '') : '',
    code: req.params.code,
  });
});

// Admin: create a new single-use invite.
router.post('/', requireAuth, requireAdmin, async (req, res) => {
  const email = String((req.body || {}).email || '').trim().toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Enter a valid email or leave it blank.' });
  }
  const token = crypto.randomBytes(5).toString('hex').slice(0, 10);
  const expires = new Date(Date.now() + SEVEN_DAYS).toISOString();
  const info = await db.qRun(
    'INSERT INTO invites (token, locked_email, created_by, expires_at) VALUES (?, ?, ?, ?)',
    [token, email, req.user.id, expires]
  );
  // qRun only returns changes; fetch the new row by token.
  const row = await db.qOne('SELECT * FROM invites WHERE token = ?', [token]);
  const code = makeCode(row.id, token);
  res.status(201).json({
    invite: {
      id: row.id, code, url: `${publicBase(req)}/invite/${code}`,
      lockedEmail: email, expiresAt: expires, usedAt: null, usedBy: null, status: 'unused',
      message: messageFor(code, req),
    },
  });
});

// Admin: list invites (expired ones are removed first).
router.get('/', requireAuth, requireAdmin, async (req, res) => {
  await cleanupExpired();
  const rows = await db.q(`
    SELECT i.*, u.artist_name AS used_by_name
    FROM invites i LEFT JOIN users u ON u.id = i.used_by
    ORDER BY i.id DESC
  `);
  res.json({
    invites: rows.map((r) => ({
      id: r.id,
      code: makeCode(r.id, r.token),
      lockedEmail: r.locked_email || '',
      createdAt: r.created_at,
      expiresAt: r.expires_at,
      usedAt: r.used_at || null,
      usedBy: r.used_by_name || null,
      status: inviteState(r),
      message: messageFor(makeCode(r.id, r.token), req),
    })),
  });
});

module.exports = router;
module.exports.findByCode = findByCode;
module.exports.validateForSignup = validateForSignup;
module.exports.inviteState = inviteState;
module.exports.messageFor = messageFor;
module.exports.cleanupExpired = cleanupExpired;
