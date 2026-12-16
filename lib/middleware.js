'use strict';
const db = require('../db');

// Attach the current user (if any) to every request.
async function loadUser(req, _res, next) {
  try {
    req.user = null;
    if (req.session && req.session.userId) {
      req.user = await db.qOne(
        'SELECT id, email, artist_name, spotify_artist_link, status, is_admin, created_at FROM users WHERE id = ?',
        [req.session.userId]
      ) || null;
    }
    next();
  } catch (err) {
    next(err);
  }
}

function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'You must be signed in.' });
  next();
}

function requireApproved(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'You must be signed in.' });
  if (!req.user.is_admin && req.user.status !== 'approved') {
    return res.status(403).json({ error: 'Your account is not approved yet.', code: 'NOT_APPROVED' });
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'You must be signed in.' });
  if (!req.user.is_admin) return res.status(403).json({ error: 'Admin access required.' });
  next();
}

function publicUser(u) {
  if (!u) return null;
  let application = {};
  try { application = typeof u.application === 'string' ? JSON.parse(u.application) : (u.application || {}); }
  catch { application = {}; }
  return {
    id: u.id,
    email: u.email,
    artistName: u.artist_name,
    spotifyArtistLink: u.spotify_artist_link,
    status: u.status,
    isAdmin: !!u.is_admin,
    application,
    createdAt: u.created_at,
  };
}

module.exports = { loadUser, requireAuth, requireApproved, requireAdmin, publicUser };
