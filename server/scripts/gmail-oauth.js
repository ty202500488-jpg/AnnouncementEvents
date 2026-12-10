/**
 * One-time helper to obtain a Gmail API refresh token (scope: gmail.send).
 *
 * Usage (from the server/ folder):
 *   1. Put GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET in server/.env
 *      (OAuth client type: "Desktop app" in Google Cloud Console).
 *   2. Run:  node scripts/gmail-oauth.js
 *   3. Open the printed URL, sign in with the sender Gmail account, and allow access.
 *   4. Copy the printed GMAIL_REFRESH_TOKEN into server/.env and Render's Environment.
 */
const http = require('http');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const CLIENT_ID = String(process.env.GMAIL_CLIENT_ID || '').trim();
const CLIENT_SECRET = String(process.env.GMAIL_CLIENT_SECRET || '').trim();
const PORT = 5555;
const REDIRECT_URI = `http://localhost:${PORT}/oauth2callback`;
const SCOPE = 'https://www.googleapis.com/auth/gmail.send';

if (!CLIENT_ID || !CLIENT_SECRET) {
  console.error('Missing GMAIL_CLIENT_ID or GMAIL_CLIENT_SECRET in server/.env');
  process.exit(1);
}

const authUrl =
  'https://accounts.google.com/o/oauth2/v2/auth?' +
  new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    response_type: 'code',
    scope: SCOPE,
    access_type: 'offline',
    prompt: 'consent',
  }).toString();

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (url.pathname !== '/oauth2callback') {
    res.writeHead(404).end();
    return;
  }
  const code = url.searchParams.get('code');
  const error = url.searchParams.get('error');
  if (error || !code) {
    res.writeHead(400, { 'Content-Type': 'text/plain' }).end(`Authorization failed: ${error || 'no code'}`);
    console.error('Authorization failed:', error || 'no code');
    server.close();
    return;
  }

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: CLIENT_ID,
        client_secret: CLIENT_SECRET,
        redirect_uri: REDIRECT_URI,
        grant_type: 'authorization_code',
      }),
    });
    const data = await tokenRes.json();
    if (!tokenRes.ok || !data.refresh_token) {
      throw new Error(JSON.stringify(data));
    }
    res.writeHead(200, { 'Content-Type': 'text/plain' }).end('Success! You can close this tab and return to the terminal.');
    console.log('\nSUCCESS. Add this to server/.env and to Render > Environment:\n');
    console.log(`GMAIL_REFRESH_TOKEN=${data.refresh_token}\n`);
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain' }).end('Token exchange failed. See terminal.');
    console.error('Token exchange failed:', err.message);
  } finally {
    server.close();
  }
});

server.listen(PORT, () => {
  console.log('Open this URL in your browser and sign in with the SENDER Gmail account:\n');
  console.log(authUrl + '\n');
});
