'use strict';
// Connects Gmail to Vote Watch. Started by connect-gmail.cmd. Needed once.
//   1. The Google key: the one Buyee Watch already has. No new Google Cloud project (CEO, 25 Dec 2026).
//   2. You sign in and allow two things: read email, send email.
//   3. The key goes into Windows Credential Manager. No new file keeps it, and nothing secret is shown here.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const readline = require('node:readline');
const { execFile, spawnSync } = require('node:child_process');
const { SCOPES, TOKEN_URL, createGmail } = require('../src/lib/gmail');
const { loadVotes } = require('../src/lib/votes');
const { same } = require('../src/lib/sorter');
const ROOT = path.join(__dirname, '..');
class Stop extends Error {} // a normal ending with a plain message

function readKeyFile(file) {
  try { const k = JSON.parse(fs.readFileSync(file, 'utf8')).installed; return k && k.client_id && k.client_secret ? { file, client_id: k.client_id, client_secret: k.client_secret } : null; } catch { return null; }
}
// Buyee Watch signs in with a Google key of its own app. Only its two key lines are read, only after you say
// yes, and nothing in that folder is changed. Its own Gmail sign-in (the token) is never read.
function buyeeKey(file) {
  let text = ''; try { text = fs.readFileSync(file, 'utf8'); } catch { return null; }
  const get = (name) => ((new RegExp('^[ \\t]*' + name + '[ \\t]*=[ \\t]*(.*?)[ \\t]*\\r?$', 'm').exec(text) || [])[1] || '').replace(/^["']|["']$/g, '');
  const k = { client_id: get('GMAIL_CLIENT_ID'), client_secret: get('GMAIL_CLIENT_SECRET') };
  return k.client_id && k.client_secret ? k : null;
}
// Only the Downloads folder, and only files with Google's own name for a key.
function newestKeyFile(dirs, after = 0) {
  const hits = [];
  for (const d of dirs) { let names = []; try { names = fs.readdirSync(d); } catch { continue; }
    for (const n of names) if (/^client_secret.*\.json$/i.test(n)) { const f = path.join(d, n); const at = fs.statSync(f).mtimeMs; if (at >= after && readKeyFile(f)) hits.push({ f, at }); } }
  hits.sort((a, b) => b.at - a.at); return hits.length ? readKeyFile(hits[0].f) : null;
}
// Opens the Google sign-in and waits on this PC for the answer.
function signIn(key, account, { fetchFn, openBrowser, say, waitMs = 10 * 60 * 1000 }) {
  const state = crypto.randomBytes(16).toString('hex'); const verifier = crypto.randomBytes(48).toString('base64url');
  return new Promise((ok, no) => {
    let back = ''; const timer = setTimeout(() => finish(new Stop('Nobody signed in for 10 minutes. Start connect-gmail.cmd again.')), waitMs);
    function finish(err, value) { clearTimeout(timer); server.close(); server.closeAllConnections(); if (err) no(err); else ok(value); }
    const page = (res, text) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', Connection: 'close' }); return new Promise((r) => res.end('<!doctype html><meta charset="utf-8"><title>Vote Watch</title><body style="font:22px system-ui;padding:15vh 10vw">' + text, r)); };
    const server = http.createServer(async (req, res) => {
      const q = new URL(req.url, back).searchParams;
      if (!q.get('state')) { res.writeHead(404); return res.end(); }
      if (q.get('state') !== state) { await page(res, 'This sign-in is not from this window. Please start again.'); return undefined; }
      if (!q.get('code')) { await page(res, 'Google was not allowed. You can close this tab.'); return finish(new Stop('You pressed Cancel at Google. Start connect-gmail.cmd again when you want.')); }
      await page(res, 'Thank you. You can close this tab and go back to the black window.');
      try {
        const r = await fetchFn(TOKEN_URL, { method: 'POST', body: new URLSearchParams({ code: q.get('code'), client_id: key.client_id, client_secret: key.client_secret, redirect_uri: back, grant_type: 'authorization_code', code_verifier: verifier }), signal: AbortSignal.timeout(20000) });
        const j = await r.json().catch(() => ({}));
        return r.ok && j.refresh_token ? finish(null, j) : finish(new Stop('Google did not accept this key (' + (j.error || 'HTTP ' + r.status) + '). Make a new one and try again.'));
      } catch { return finish(new Stop('No internet. Try again in a minute.')); }
    });
    server.on('error', finish);
    server.listen(0, '127.0.0.1', () => {
      back = 'http://127.0.0.1:' + server.address().port + '/';
      const url = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ client_id: key.client_id, redirect_uri: back, response_type: 'code', scope: SCOPES.join(' '), access_type: 'offline', prompt: 'consent', login_hint: account, state, code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' });
      say('  If no page opens, copy this link into your browser:\n  ' + url + '\n'); openBrowser(url);
    });
  });
}
async function connect({ dropped = '', saved = null, account, buyee = [], downloads = [], say = console.log, ask, openBrowser, saveKeys, fetchFn = fetch, waitMs }) {
  say('\n  Vote Watch: connect Gmail (' + account + ')\n');
  // 1. The key
  let key = dropped ? readKeyFile(dropped) : null;
  if (dropped && !key) throw new Stop('This is not a Google key for a desktop app.');
  if (key) say('  Step 1 of 3: using the key file you dropped here.');
  else if (saved && saved.client_id && saved.client_secret) { key = { client_id: saved.client_id, client_secret: saved.client_secret }; say('  Step 1 of 3: using the Google key Vote Watch already has.'); }
  const env = key ? '' : buyee.find((f) => fs.existsSync(f));
  if (env) {
    say(['  Step 1 of 3: the Google key', '', '  Buyee Watch already has a Google key on this PC, so no new one is needed.', '  Vote Watch reads two lines (client ID and secret) from ' + env + '.', '  Nothing there is changed, and Buyee Watch keeps its own sign-in.', ''].join('\n'));
    const a = (await ask('  Use this key? [Y/n] ')).toLowerCase();
    if (a !== 'n' && a !== 'no') { key = buyeeKey(env); say(key ? '  OK.' : '  The two lines are empty there.'); }
  }
  if (!key) { key = newestKeyFile(downloads, Date.now() - 24 * 3600e3); if (key) say('  Step 1 of 3: found a Google key file in Downloads.'); }
  if (!key) throw new Stop('There is no Google key to use. Nothing was changed. If you have a client_secret file, drag it onto connect-gmail.cmd.');
  // 2. The sign-in
  say(['', '  Step 2 of 3: a Google page opens now.', '    1. Choose ' + account + '.', '    2. Google may say it has not verified the app. It is your own app: press "Advanced",', '       then "Go to Buyee Watch Alerts".', '    3. Tick both boxes (read email, send email), then press Continue.', ''].join('\n'));
  let keys; let gmail;
  for (let i = 0; ; i++) {
    const t = await signIn(key, account, { fetchFn, openBrowser, say, waitMs });
    const missing = SCOPES.filter((s) => !String(t.scope || '').split(' ').includes(s));
    keys = { client_id: key.client_id, client_secret: key.client_secret, refresh_token: t.refresh_token, address: account };
    if (!missing.length) break;
    if (i === 2) throw new Stop('Both boxes are needed. Start connect-gmail.cmd again.');
    say('  One box was not ticked: ' + missing.map((s) => (s.endsWith('readonly') ? 'read email' : 'send email')).join(' and ') + '. The page opens again. Tick both.\n');
  }
  // 3. Test it, then save it
  for (let i = 0; ; i++) {
    gmail = createGmail(keys, { fetchFn });
    try { const who = await gmail.profile(); if (!same(who, account)) throw new Stop('You signed in as ' + who + ', but the votes go to ' + account + '. Start again and choose that account.'); break; } catch (e) {
      if (e instanceof Stop || i === 10) throw e;
      if (e.code === 'api-off') { say('  Gmail is switched off for this key. The switch is here: ' + e.link); } else say('  ' + e.message + '.');
      await ask('  Then press Enter here to try again. ');
    }
  }
  saveKeys(JSON.stringify(keys));
  say('  Step 3 of 3: tested and saved in Windows Credential Manager.');
  if (key.file) {
    const a = (await ask('\n  The downloaded key file is not needed any more. Delete it now? [Y/n] ')).toLowerCase();
    if (a === 'n' || a === 'no') say('  Kept. Please delete it soon: ' + key.file); else { try { fs.unlinkSync(key.file); say('  Deleted.'); } catch (e) { say('  I could not delete it (' + e.code + '). Please delete it yourself: ' + key.file); } }
  }
  say('\n  Done. Gmail is connected.');
}

// ---------- the real helpers, for Windows ----------
function ask(q) {
  return new Promise((ok, no) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.on('close', () => no(new Stop('The window got no answer. Start connect-gmail.cmd again when you want.'))); // does nothing after an answer
    rl.question(q, (a) => { ok(a.trim()); rl.close(); });
  });
}
function openBrowser(url) { execFile('rundll32.exe', ['url.dll,FileProtocolHandler', url], () => {}); }
function saveKeys(json) {
  const r = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT, 'windows', 'keys.ps1'), '-Save'], { input: json, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0 || !/saved/.test(r.stdout || '')) throw new Stop('Windows did not save the key: ' + String((r.stderr || r.stdout || (r.error && r.error.message) || '')).trim().split('\n')[0]);
}
async function run() {
  if (process.platform !== 'win32') throw new Stop('This runs on Windows only.');
  const { votes, problems } = loadVotes(path.join(ROOT, 'votes')); if (!votes.length) throw new Stop('There is no vote file in the votes folder. ' + problems.join(' '));
  let saved = null; try { saved = JSON.parse(process.env.VOTE_WATCH_KEYS); } catch { /* the first time */ } delete process.env.VOTE_WATCH_KEYS;
  const buyee = [path.join(path.parse(ROOT).root, 'buyee-watch', '.env'), path.join(ROOT, '..', 'buyee-watch', '.env')];
  await connect({ dropped: process.argv[2] || '', saved, account: votes[0].inbox, buyee, downloads: [path.join(process.env.USERPROFILE || '', 'Downloads')], ask, openBrowser, saveKeys });
}
if (require.main === module) run().then(() => process.exit(0), (e) => { console.log('\n  Stopped: ' + e.message); process.exit(1); });
module.exports = { connect, buyeeKey, newestKeyFile, readKeyFile, saveKeys, Stop };
