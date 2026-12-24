'use strict';
const test = require('node:test'); const assert = require('node:assert'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const token = require('../src/lib/token'); const ballotLib = require('../src/lib/ballot'); const storeLib = require('../src/lib/store'); const { buildRaw, gmail } = require('../src/lib/mail'); const { createApp } = require('../src/app'); const { invite } = require('../tools/invite');
const SECRET = 's'.repeat(40); const example = () => JSON.parse(fs.readFileSync(path.join(__dirname, '../ballots/example.json'), 'utf8'));
async function start(t, { mailFails = false, clock = Date.parse('2026-12-25T00:00:00Z') } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sv-')); const b = example(); const sent = []; const c = { now: clock, fail: mailFails };
  const store = storeLib.open(dir); const mail = { ready: true, send: async (m) => { if (c.fail) throw new Error('down'); sent.push(m); } };
  const app = createApp({ ballots: new Map([[b.id, b]]), store, mail, secret: SECRET, inbox: 'owner@example.com', now: () => c.now });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); t.after(() => { app.server.close(); app.server.closeAllConnections(); });
  const base = 'http://127.0.0.1:' + app.server.address().port; const link = (v) => base + '/v/' + b.id + '/' + v + '/' + token.sign(SECRET, b.id, v);
  const press = (url, body, headers = { 'Content-Type': 'application/json' }) => fetch(url, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });
  return { dir, b, sent, c, store, app, base, link, press };
}
test('one press saves the vote and emails JSON', async (t) => {
  const s = await start(t); const r = await s.press(s.link('a'), { question: 'keep', choice: 'close' }); assert.equal(r.status, 200); await s.app.flushMail();
  assert.equal(s.sent.length, 1); assert.equal(s.sent[0].to, 'owner@example.com'); const j = JSON.parse(s.sent[0].text);
  assert.deepEqual([j.ballot, j.voter, j.voter_name, j.question, j.vote, j.vote_text], ['example-1', 'a', 'เอ', 'keep', 'close', 'เลิกห้าง']);
});
test('opening the link, or HEAD, never votes', async (t) => { const s = await start(t); assert.equal((await fetch(s.link('a'))).status, 200); await fetch(s.link('a'), { method: 'HEAD' }); assert.equal(s.store.all().length, 0); });
test('a link works only for its own voter and is checked fully', async (t) => {
  const s = await start(t); const good = s.link('a');
  for (const bad of [good.replace('/a/', '/b/'), good.slice(0, -1), good + 'x', good.replace('/a/', '/nobody/'), s.base + '/v/other/a/x']) { assert.equal((await fetch(bad)).status, 404); assert.equal((await s.press(bad, { question: 'keep', choice: 'close' })).status, 404); }
  assert.equal(s.store.all().length, 0);
});
test('answers can change, the latest one counts, the same press twice is saved once', async (t) => {
  const s = await start(t); const u = s.link('a'); await s.press(u, { question: 'keep', choice: 'close' }); await s.press(u, { question: 'keep', choice: 'close' }); await s.press(u, { question: 'keep', choice: 'keep' });
  assert.equal(s.store.all().length, 2); assert.deepEqual(s.store.latest('example-1', 'a'), { keep: 'keep' }); assert.deepEqual(s.store.latest('example-1', 'b'), {});
});
test('no votes after closing time', async (t) => { const s = await start(t); s.c.now = Date.parse(s.b.closesAt); assert.equal((await s.press(s.link('a'), { question: 'keep', choice: 'close' })).status, 403); assert.match(await (await fetch(s.link('a'))).text(), /ปิดโหวตแล้ว/); assert.equal(s.store.all().length, 0); });
test('bad input is refused', async (t) => {
  const s = await start(t); const u = s.link('a');
  for (const [body, code] of [['nope', 400], ['null', 400], [{ question: 'x', choice: 'close' }, 400], [{ question: 'keep', choice: 'rosemary' }, 400], ['{"a":"' + 'x'.repeat(5000) + '"}', 400]]) assert.equal((await s.press(u, body)).status, code);
  assert.equal((await s.press(u, { question: 'keep', choice: 'close' }, { 'Content-Type': 'text/plain' })).status, 415); assert.equal((await fetch(u, { method: 'DELETE' })).status, 405); assert.equal(s.store.all().length, 0);
});
test('too many presses are slowed down', async (t) => { const s = await start(t); const u = s.link('a'); let last; for (let i = 0; i < 41; i++) last = await s.press(u, { question: 'keep', choice: i % 2 ? 'keep' : 'close' }); assert.equal(last.status, 429); assert.equal((await s.press(s.link('b'), { question: 'keep', choice: 'keep' })).status, 200); });
test('if email is down the vote is kept and sent later, once', async (t) => {
  const s = await start(t, { mailFails: true }); assert.equal((await s.press(s.link('a'), { question: 'keep', choice: 'close' })).status, 200); await s.app.flushMail(); assert.equal(s.sent.length, 0); assert.equal(s.store.unmailed().length, 1);
  s.c.fail = false; await Promise.all([s.app.flushMail(), s.app.flushMail()]); assert.equal(s.sent.length, 1); assert.equal(storeLib.open(s.dir).unmailed().length, 0);
});
test('an edited or removed line in the vote file is found', async (t) => {
  const s = await start(t); await s.press(s.link('a'), { question: 'keep', choice: 'close' }); await s.press(s.link('b'), { question: 'keep', choice: 'keep' }); await s.press(s.link('b'), { question: 'crop', choice: 'both' }); const f = path.join(s.dir, 'votes.jsonl'); const ok = fs.readFileSync(f, 'utf8'); assert.equal(storeLib.verify(storeLib.readLines(f)).ok, true);
  fs.writeFileSync(f, ok.replace('"choice":"close"', '"choice":"keep"')); assert.throws(() => storeLib.open(s.dir), /line 1/);
  fs.writeFileSync(f, ok.split('\n').filter((_, i) => i !== 1).join('\n')); assert.throws(() => storeLib.open(s.dir), /line 2/);
});
test('pages are private and names cannot carry code', async (t) => {
  const s = await start(t); s.b.voters[0].name = '<img src=x onerror=alert(1)>'; const r = await fetch(s.link('a')); const h = await r.text(); assert.ok(!h.includes('<img')); assert.equal(r.headers.get('referrer-policy'), 'no-referrer'); assert.equal(r.headers.get('cache-control'), 'no-store'); assert.match(r.headers.get('content-security-policy'), /default-src 'none'/);
  assert.equal((await fetch(s.base + '/')).status, 404); assert.match(await (await fetch(s.base + '/v/privacy/example-1')).text(), /In English/);
});
test('short secrets and bad ballots are refused', () => {
  assert.throws(() => token.sign('short', 'a', 'b')); const b = example(); b.closesAt = '2026-12-27T20:00:00'; assert.throws(() => ballotLib.validate(b), /time zone/); const d = example(); d.voters[1].id = 'a'; assert.throws(() => ballotLib.validate(d), /repeated/);
});
test('Thai subjects survive, and nobody can add email headers', () => {
  const subject = '[vote] VPD · วาเลนไทน์ · รอมีลูกค้าประจำก่อน ขอเสียงโหวตจากหุ้นส่วน'; const raw = buildRaw({ from: 'a@x.com', to: 'b@x.com\r\nBcc: evil@x.com', subject, text: 'hi' });
  assert.ok(!/^Bcc:/m.test(raw)); const enc = /Subject: ([\s\S]*?)\r\nMIME/.exec(raw)[1]; assert.equal(enc.split('\r\n ').map((w) => { assert.ok(w.length <= 75); return Buffer.from(/\?B\?(.*)\?=/.exec(w)[1], 'base64').toString(); }).join(''), subject);
});
test('Gmail gets the token first, then the email; no keys means not ready', async () => {
  const calls = []; const f = async (u, o) => { calls.push([u, o]); return { ok: true, json: async () => ({ access_token: 'T' }) }; };
  const g = gmail({ GMAIL_ADDRESS: 'o@x.com', GMAIL_CLIENT_ID: 'i', GMAIL_CLIENT_SECRET: 's', GMAIL_REFRESH_TOKEN: 'r' }, f); await g.send({ to: 'b@x.com', subject: 's', text: '{}' }); assert.equal(calls.length, 2); assert.equal(calls[1][1].headers.Authorization, 'Bearer T'); assert.equal(gmail({}).ready, false);
});
test('the invite has the voter link in the text and the button', () => { const b = example(); const m = invite(b, b.voters[0], 'https://x.ts.net/v/1'); assert.equal(m.to, 'a@example.com'); assert.ok(m.text.includes('https://x.ts.net/v/1') && m.html.includes('href="https://x.ts.net/v/1"')); });
