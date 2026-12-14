'use strict';
const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { publicUser } = require('../middleware');

const router = express.Router();

function validEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

router.post('/signup', (req, res) => {
  const { email, password, artistName, spotifyArtistLink } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  const name = String(artistName || '').trim();
  const spotify = String(spotifyArtistLink || '').trim();

  if (!validEmail(cleanEmail)) return res.status(400).json({ error: 'Enter a valid email address.' });
  if (typeof password !== 'string' || password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  if (name.length < 2) return res.status(400).json({ error: 'Artist name is required.' });
  if (!/^https?:\/\/open\.spotify\.com\//i.test(spotify)) {
    return res.status(400).json({ error: 'Enter a valid Spotify Artist Link (https://open.spotify.com/artist/...).' });
  }
  if (db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail)) {
    return res.status(409).json({ error: 'An account with that email already exists.' });
  }

  // The very first registered account becomes the approved Admin.
  const count = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
  const isAdmin = count === 0 ? 1 : 0;
  const status = isAdmin ? 'approved' : 'pending';
  const hash = bcrypt.hashSync(password, 10);

  const info = db.prepare(`
    INSERT INTO users (email, password_hash, artist_name, spotify_artist_link, status, is_admin)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(cleanEmail, hash, name, spotify, status, isAdmin);

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  req.session.userId = user.id;
  res.status(201).json({ user: publicUser(user), firstAdmin: !!isAdmin });
});

router.post('/login', (req, res) => {
  const { email, password } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(cleanEmail);
  if (!user || !bcrypt.compareSync(String(password || ''), user.password_hash)) {
    return res.status(401).json({ error: 'Incorrect email or password.' });
  }
  req.session.userId = user.id;
  res.json({ user: publicUser(user) });
});

router.post('/logout', (req, res) => {
  if (req.session) req.session.destroy(() => {
    res.clearCookie('soundwave.sid');
    res.json({ ok: true });
  });
});

module.exports = router;
