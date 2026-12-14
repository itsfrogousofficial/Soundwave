'use strict';
/* One-time Google Drive authorization.
 * Run: node scripts/authorize-drive.js
 * It opens a browser URL where you choose WHICH Google account to use (important
 * if you have several), then prints the environment variables to paste into Render.
 */

const fs = require('fs');
const http = require('http');
const path = require('path');
const { google } = require('googleapis');

const ROOT = path.join(__dirname, '..');
const ENV_PATH = path.join(ROOT, '.env');
const REDIRECT_URI = 'http://localhost:3001/callback';

function loadEnv() {
  const out = {};
  if (!fs.existsSync(ENV_PATH)) return out;
  for (const line of fs.readFileSync(ENV_PATH, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}

const env = loadEnv();
const CLIENT_ID = process.env.GOOGLE_CLIENT_ID || env.GOOGLE_CLIENT_ID;
const CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || env.GOOGLE_CLIENT_SECRET;

if (!CLIENT_ID || !CLIENT_SECRET) {
  console.error('\nSet GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env or as environment variables first.\n');
  process.exit(1);
}

const oauth = new google.auth.OAuth2(CLIENT_ID, CLIENT_SECRET, REDIRECT_URI);
const url = oauth.generateAuthUrl({
  access_type: 'offline',
  prompt: 'select_account consent',
  scope: ['https://www.googleapis.com/auth/drive.file'],
});

console.log('\n=== Soundwave → Google Drive ===');
console.log('Open this URL and SIGN IN WITH THE GOOGLE ACCOUNT THAT HAS ENOUGH DRIVE SPACE:\n');
console.log(url + '\n');

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://localhost:3001');
    const code = u.searchParams.get('code');
    if (!code) { res.end('Missing code.'); return; }
    const { tokens } = await oauth.getToken(code);
    oauth.setCredentials(tokens);
    const drive = google.drive({ version: 'v3', auth: oauth });
    const about = await drive.about.get({ fields: 'user(displayName,emailAddress),storageQuota(limit,usage)' });
    const user = about.data.user || {};
    const q = about.data.storageQuota || {};
    const limit = q.limit ? (Number(q.limit) / 1e9).toFixed(1) + ' GB' : 'unknown';
    const used = q.usage ? (Number(q.usage) / 1e9).toFixed(1) + ' GB' : '0 GB';

    const block = [
      `GOOGLE_REFRESH_TOKEN=${tokens.refresh_token || ''}`,
      `GOOGLE_CLIENT_ID=${CLIENT_ID}`,
      `GOOGLE_CLIENT_SECRET=${CLIENT_SECRET}`,
      `GOOGLE_REDIRECT_URI=${REDIRECT_URI}`,
    ].join('\n');

    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(`Authorized!\n\nAccount: ${user.emailAddress || 'unknown'} (${user.displayName || ''})\nDrive storage: ${used} of ${limit} used\n\nPaste these into Render → Environment:\n\n${block}\n\nYou can close this tab.`);
    console.log(`\nAuthorized account: ${user.emailAddress}`);
    console.log(`Drive quota: ${used} / ${limit}\n`);
    console.log('Paste these into your Render environment variables:\n' + block + '\n');
    server.close();
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end('Error: ' + err.message);
    console.error(err);
  }
});

server.listen(3001, () => console.log('Waiting for Google callback on http://localhost:3001/callback ...'));
