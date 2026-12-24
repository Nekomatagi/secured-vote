'use strict';
const test = require('node:test'); const assert = require('node:assert'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { fakeGoogle } = require('./fake-google'); const { connect, newestKeyFile, KEY_PAGE } = require('../tools/connect-gmail'); const R = 'https://www.googleapis.com/auth/gmail.readonly'; const W = 'https://www.googleapis.com/auth/gmail.send';
const keyFile = (dir, name = 'client_secret_1.json', body = { installed: { client_id: 'cid', client_secret: 'GOCSPX-test' } }) => { const f = path.join(dir, name); fs.writeFileSync(f, JSON.stringify(body)); return f; };
// Plays the person: presses Enter, and at Google presses Allow.
async function play({ google = fakeGoogle(), onAsk = () => '', allow = (u) => u.searchParams.get('redirect_uri') + '?code=c1&state=' + u.searchParams.get('state'), ...more } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cg-')); const s = { dir, google, said: [], asked: [], opened: [], saved: [] };
  s.run = () => connect({ account: 'owner@example.com', downloads: [dir], say: (t) => s.said.push(t), ask: async (q) => { s.asked.push(q); return onAsk(q, s) || ''; }, saveKeys: (j) => s.saved.push(JSON.parse(j)), fetchFn: google.fetch, waitMs: 3000,
    openBrowser: (url) => { s.opened.push(url); const u = new URL(url); if (u.hostname === 'accounts.google.com') { const to = allow(u, s); if (to) fetch(to).catch(() => {}); } }, ...more });
  return s;
}
test('first time: opens the Google page, waits for the file, signs in, saves, deletes the file', async () => {
  const s = await play({ onAsk: (q, x) => { if (/Press Enter/.test(q) && x.asked.length === 2) keyFile(x.dir); } }); await s.run();
  assert.equal(s.opened[0], KEY_PAGE); assert.deepEqual(s.saved, [{ client_id: 'cid', client_secret: 'GOCSPX-test', refresh_token: 'refresh-1', address: 'owner@example.com' }]); assert.deepEqual(fs.readdirSync(s.dir), []);
  const u = new URL(s.opened[1]); assert.equal(u.searchParams.get('scope'), R + ' ' + W); assert.equal(u.searchParams.get('code_challenge_method'), 'S256'); assert.equal(u.searchParams.get('login_hint'), 'owner@example.com'); assert.match(u.searchParams.get('redirect_uri'), /^http:\/\/127\.0\.0\.1:\d+\/$/);
  assert.ok(!/GOCSPX|refresh-1/.test(s.said.join('') + s.asked.join('')), 'nothing secret is shown');
});
test('a box that was not ticked: it says which one and opens the page again', async () => {
  let n = 0; const google = fakeGoogle(); const real = google.fetch; google.fetch = async (u, i) => { const r = await real(u, i); if (!String(u).includes('oauth2')) return r; const j = await r.json(); return new Response(JSON.stringify({ ...j, scope: n++ ? R + ' ' + W : W })); };
  const s = await play({ google }); keyFile(s.dir); await s.run(); assert.equal(s.opened.length, 2); assert.match(s.said.join('\n'), /not ticked: read email\./); assert.equal(s.saved.length, 1);
});
test('Gmail switched off for the key: opens the right page and tries again', async () => {
  const google = fakeGoogle(); google.down = 'api-off'; const s = await play({ google, onAsk: (q) => { if (/try again/.test(q)) google.down = ''; } }); keyFile(s.dir); await s.run(); assert.ok(s.opened.includes('https://console.developers.google.com/apis/api/gmail.googleapis.com/overview?project=123')); assert.equal(s.saved.length, 1);
});
test('the wrong account, Cancel, a fake answer and nobody there save nothing', async () => {
  const google = fakeGoogle({ owner: 'other@example.com' }); const a = await play({ google }); keyFile(a.dir); await assert.rejects(a.run(), /signed in as other@example.com/);
  const b = await play({ allow: (u) => u.searchParams.get('redirect_uri') + '?error=access_denied&state=' + u.searchParams.get('state') }); keyFile(b.dir); await assert.rejects(b.run(), /Cancel/);
  const c = await play({ allow: (u) => u.searchParams.get('redirect_uri') + '?code=evil&state=wrong', waitMs: 400 }); keyFile(c.dir); await assert.rejects(c.run(), /Nobody signed in/); assert.ok(!c.google.calls.some((x) => x.startsWith('token')));
  assert.deepEqual([...a.saved, ...b.saved, ...c.saved], []); assert.equal(fs.readdirSync(a.dir).length, 1);
});
test('key files: only desktop keys with the right name, the newest first; "n" keeps the file; a saved key works again', async () => {
  const s = await play({ onAsk: (q) => (/Delete it/.test(q) ? 'n' : '') }); keyFile(s.dir, 'client_secret_web.json', { web: { client_id: 'w', client_secret: 'x' } }); keyFile(s.dir, 'notes.json'); assert.equal(newestKeyFile([s.dir, '/nowhere']), null);
  const old = keyFile(s.dir, 'client_secret_old.json', { installed: { client_id: 'old', client_secret: 'x' } }); fs.utimesSync(old, 1e9, 1e9); keyFile(s.dir); assert.equal(newestKeyFile([s.dir]).client_id, 'cid'); await s.run(); assert.equal(fs.readdirSync(s.dir).length, 4);
  const t = await play({ saved: { client_id: 'cid2', client_secret: 'y', refresh_token: 'old', address: 'owner@example.com' } }); await t.run(); assert.equal(t.saved[0].client_id, 'cid2'); assert.equal(t.opened.length, 1); assert.equal(t.asked.length, 0); await assert.rejects((await play({ dropped: '/nowhere.json' })).run(), /not a Google key/);
});
