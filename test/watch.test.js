'use strict';
const test = require('node:test'); const assert = require('node:assert'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { fakeGoogle, PASS } = require('./fake-google');
const { validate, loadVotes } = require('../src/lib/votes'); const { openJournal } = require('../src/lib/journal'); const { createGmail, textOf, htmlToText } = require('../src/lib/gmail');
const { createWatcher } = require('../src/lib/watcher'); const { createAi, choose, clean } = require('../src/lib/ai'); const S = require('../src/lib/sorter'); const { main, loadRules, takeKeys, nextWait } = require('../src/watch'); const { createLog } = require('../src/lib/log');
const KEYS = { client_id: 'id', client_secret: 'secret-value', refresh_token: 'refresh-value', address: 'owner@example.com' };
const VOTE = () => validate({ id: 'FARM-1', topic: 'weekly', title: { th: 'ส่งโรสแมรี่ให้ร้านอาหารได้ทุกสัปดาห์', en: 'Supply restaurants every week' }, askedAt: '2026-12-25T06:25:31+07:00', inbox: 'owner@example.com', search: 'FARM', askSubject: 'FARM: เป้าหมายต่อไป ตกลงไหมครับ', voteSubject: 'FARM เป้าหมายต่อไป',
  options: [{ id: 'agree', letter: 'A', th: 'ตกลง', en: 'Agree' }, { id: 'discuss', letter: 'B', th: 'ขอคุยก่อน', en: 'Talk first' }], voters: [{ id: 'mo', th: 'พี่โม', en: "P'Mo", emails: ['mo.vwtest@gmail.com'] }, { id: 'pat', th: 'แพท', en: 'Pat', emails: ['pat@example.com'] }] });
const BUTTON = (letter, th, vote) => ({ subject: 'FARM เป้าหมายต่อไป: ' + letter + ': ' + th, text: '{"ballot": "FARM-1", "topic": "weekly", "vote": "' + vote + '"}' });
const A = BUTTON('A', 'ตกลง', 'agree'); const B = BUTTON('B', 'ขอคุยก่อน', 'discuss'); const RE = 'Re: FARM: เป้าหมายต่อไป ตกลงไหมครับ';
function setup({ dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vw-')), google = fakeGoogle(), ai = false } = {}) {
  const c = { now: Date.parse('2026-12-25T02:12:30Z') }; const vote = VOTE(); const journal = openJournal(dir, 'watch');
  const w = createWatcher({ load: () => ({ votes: [vote], problems: [] }), gmail: createGmail(KEYS, { fetchFn: google.fetch, now: () => c.now }), journal, ai: ai ? createAi({ fetchFn: google.fetch }) : null, now: () => c.now });
  return { dir, google, vote, journal, w, c, tally: () => S.tally(vote, journal.all()) };
}

test('a button press is counted once, saved first, and you get one Thai-first alert', async () => {
  const s = setup(); assert.deepEqual(await s.w.check(), { ok: true, found: 0 }); assert.equal(s.google.sent.length, 0);
  s.google.mail({ from: 'mo.vwtest@gmail.com', ...A }); assert.equal((await s.w.check()).found, 1); await s.w.check(); await s.w.check();
  assert.equal(s.google.sent.length, 1); const m = s.google.sent[0];
  assert.equal(m.to, 'owner@example.com'); assert.equal(m.subject, '✅ พี่โมโหวต A: ตกลง (1/2)'); assert.ok(m.text.indexOf('พี่โมโหวตแล้ว') === 0 && m.text.includes('ยังรอ แพท') && m.text.includes("P'Mo voted A: Agree. 1 of 2 have voted. Still waiting for Pat.")); assert.ok(m.text.indexOf('พี่โม') < m.text.indexOf("P'Mo"));
  assert.ok(!m.subject.includes('FARM'), 'an alert must never look like a vote'); assert.equal(s.google.calls.filter((c) => c.startsWith('open')).length, 1, 'each email is opened once');
  assert.deepEqual([s.tally().voted, s.tally().done], [1, false]);
});
test('when both have voted you hear the result, and the checks slow down', async () => {
  const s = setup(); s.google.mail({ from: 'mo.vwtest@gmail.com', ...A }); s.google.mail({ from: 'pat@example.com', ...A, at: '2026-12-25T02:13:00Z' }); await s.w.check();
  assert.deepEqual(s.google.sent.map((m) => m.subject), ['✅ พี่โมโหวต A: ตกลง (1/2)', '🎉 โหวตครบแล้ว: ตกลงทุกคน (2/2)']); assert.equal(s.w.allDone(), true);
  const t = setup(); t.google.mail({ from: 'mo.vwtest@gmail.com', ...A }); t.google.mail({ from: 'pat@example.com', ...B }); await t.w.check(); assert.equal(t.google.sent[1].subject, '🎉 โหวตครบแล้ว: ตกลง 1 · ขอคุยก่อน 1 (2/2)');
  const rules = loadRules('none'); assert.equal(nextWait(rules, { done: false, errors: 0 }), 20000); assert.equal(nextWait(rules, { done: true, errors: 0 }), 600000); assert.ok(nextWait(rules, { done: false, errors: 9 }) <= 600000);
});
test('the latest vote counts; the same answer twice gives no second alert', async () => {
  const s = setup(); s.google.mail({ from: 'mo.vwtest@gmail.com', ...A }); await s.w.check(); s.google.mail({ from: 'mo.vwtest@gmail.com', ...A, at: '2026-12-25T02:14:00Z' }); await s.w.check(); assert.equal(s.google.sent.length, 1);
  s.google.mail({ from: 'mo.vwtest@gmail.com', ...B, at: '2026-12-25T02:20:00Z' }); await s.w.check(); assert.equal(s.google.sent[1].subject, '🔁 พี่โมเปลี่ยนเป็น B: ขอคุยก่อน (1/2)'); assert.equal(s.tally().voters[0].option.id, 'discuss'); assert.equal(s.journal.all().length, 3);
});
test('a reply of just "A" or "ตกลงครับ" counts; longer words do not, and AI only adds a line', async () => {
  const vote = VOTE(); for (const [w, id] of [['A', 'agree'], ['a.', 'agree'], ['ตกลงครับ', 'agree'], ['A: ตกลงนะครับ', 'agree'], ['B ขอคุยก่อนค่ะ', 'discuss'], ['Talk first', 'discuss']]) assert.equal(S.exactAnswer(vote, w).id, id, w);
  for (const w of ['', 'ตกลงครับ แต่ขอดูราคาก่อน', 'ไม่ตกลง', 'AB', 'โอเค']) assert.equal(S.exactAnswer(vote, w), null, w);
  const s = setup({ ai: true }); s.google.ollama = async () => '{"sounds_like":"discuss","english":"He agrees, but wants to see the price first."}';
  s.google.mail({ from: 'mo.vwtest@gmail.com', subject: RE, text: 'ตกลงครับ แต่ขอดูราคาปุ๋ยก่อน\n\nส่งจาก iPhone ของฉัน\n\nในวันที่ ศ. 25 ธ.ค. 2026 เวลา 06:25 Owner <owner@example.com>\nเขียนว่า:\n\n> A: ตกลง\n> B: ขอคุยก่อน' }); await s.w.check();
  assert.equal(s.tally().voted, 0); const m = s.google.sent[0]; assert.equal(m.subject, '💬 พี่โมตอบเป็นข้อความ ยังไม่นับเป็นโหวต'); assert.ok(m.text.includes('“ตกลงครับ แต่ขอดูราคาปุ๋ยก่อน”') && !m.text.includes('iPhone') && m.text.includes('AI อ่านแล้วน่าจะหมายถึง B: ขอคุยก่อน') && m.text.includes('wants to see the price first'));
  s.google.mail({ from: 'mo.vwtest@gmail.com', subject: RE, text: 'ตกลงครับ', at: '2026-12-25T03:00:00Z' }); await s.w.check(); assert.equal(s.tally().voters[0].option.id, 'agree'); assert.equal(s.google.calls.filter((c) => c.startsWith('ollama')).length, 1, 'AI is asked once per written reply, never for a clear answer');
});
test('no Ollama, a wrong language or a broken answer: the alert still goes out', async () => {
  const vote = VOTE(); assert.equal(clean(vote, 'nonsense'), null); assert.equal(clean(vote, '{"sounds_like":"hack","english":"ภาษาไทย"}'), null); assert.deepEqual(clean(vote, '<think>x</think>{"sounds_like":"agree","english":"他同意"}'), { sounds: 'agree', en: '' });
  const s = setup({ ai: true }); s.google.mail({ from: 'mo.vwtest@gmail.com', subject: RE, text: 'ขอคิดดูก่อนนะ' }); await s.w.check(); assert.equal(s.google.sent.length, 1); assert.ok(!s.google.sent[0].text.includes('AI'));
  assert.equal(choose([{ name: 'nomic-embed-text', size: 3e8 }, { name: 'qwen2.5:1.5b', size: 1e9 }, { name: 'qwen3:8b', size: 5.2e9 }, { name: 'big:70b', size: 4e10 }]), 'qwen3:8b'); assert.equal(choose([]), '');
});
test('a fake sender is never counted, but you are told', async () => {
  const s = setup(); s.google.mail({ from: 'mo.vwtest@gmail.com', ...A, auth: ['mx.google.com; spf=softfail smtp.mailfrom=evil.example; dmarc=fail (p=NONE) header.from=gmail.com', PASS('mo.vwtest@gmail.com')] });
  s.google.mail({ from: 'pat@example.com', ...A, auth: [] }); s.google.mail({ from: 'evil@example.com', name: '"P\'Mo <mo.vwtest@gmail.com>"', ...A }); await s.w.check();
  assert.equal(s.tally().voted, 0); assert.deepEqual(s.journal.all().map((r) => r.reason), ['sender', 'sender', 'address']); assert.equal(s.google.sent.length, 3); assert.ok(s.google.sent[2].text.includes('evil@example.com')); assert.match(s.google.sent[0].subject, /ยืนยันผู้ส่งไม่ได้/);
});
test('a vote from another address can be given to its person, once', async () => {
  const s = setup(); s.google.mail({ from: 'mo@home.example', ...B }); await s.w.check(); const row = s.journal.all()[0].seq; assert.equal(s.tally().unsure.length, 1);
  assert.equal(s.w.assign(row, 'nobody'), false); assert.equal(s.w.assign(99, 'mo'), false); assert.equal(s.w.assign(row, 'mo'), true); assert.equal(s.w.assign(row, 'pat'), false); assert.deepEqual([s.tally().voters[0].option.id, s.tally().unsure.length], ['discuss', 0]);
  const t = setup(); t.google.mail({ from: 'x@y.example', ...B }); await t.w.check(); assert.equal(t.w.assign(1, ''), true); assert.deepEqual([t.tally().voted, t.tally().unsure.length], [0, 0]);
});
test('a subject and a text that disagree are not counted', async () => { const s = setup(); s.google.mail({ from: 'mo.vwtest@gmail.com', subject: A.subject, text: B.text }); await s.w.check(); assert.equal(s.tally().voted, 0); assert.equal(s.google.sent[0].subject, '⚠️ โหวตนี้ไม่ชัดเจน'); });
test('your own press is a test: you get an alert, nothing is counted', async () => {
  const s = setup(); s.google.mail({ from: 'owner@example.com', ...A, labels: ['SENT', 'INBOX', 'UNREAD'], auth: [] }); await s.w.check(); assert.equal(s.tally().voted, 0); assert.equal(s.google.sent[0].subject, '🧪 ทดสอบผ่าน ปุ่ม A ใช้ได้');
});
test('the question itself, my own replies, drafts and other emails are left alone', async () => {
  const s = setup(); s.google.mail({ from: 'owner@example.com', subject: 'FARM: เป้าหมายต่อไป ตกลงไหมครับ', text: 'A B', labels: ['SENT'], auth: [] }); s.google.mail({ from: 'owner@example.com', subject: RE, text: 'ขอบคุณครับ', labels: ['SENT'], auth: [] });
  const other = s.google.mail({ from: 'mo.vwtest@gmail.com', subject: 'FARM รูปต้นไม้', text: 'รูปมาแล้ว' }); const d = s.google.mail({ from: 'owner@example.com', ...A, labels: ['DRAFT'], auth: [] }); await s.w.check();
  assert.equal(s.google.sent.length, 0); assert.equal(s.journal.all().length, 0); assert.ok(!s.google.calls.includes('open ' + other.id), 'an email about something else is never opened'); d.labelIds = ['SENT', 'INBOX']; await s.w.check(); assert.equal(s.journal.all()[0].kind, 'test');
});
test('a vote that landed in Spam is still found, and search asks only for this vote', async () => {
  const s = setup(); s.google.mail({ from: 'mo.vwtest@gmail.com', ...A, labels: ['SPAM'] }); await s.w.check(); assert.equal(s.tally().voted, 1); assert.deepEqual(s.google.calls.filter((c) => c.startsWith('search')), ['search subject:FARM after:1798151131']);
});
test('phones: curly quotes, wrapped lines, HTML only, dots in the address, old Thai text', async () => {
  const s = setup(); s.google.mail({ from: 'movwtest@googlemail.com', subject: 'FARM  เป้าหมายต่อไป : a : ตกลง', text: '{“ballot”: “FARM-1”, “topic”: “weekly”,\r\n“vote”: “agree”}\r\n\r\nSent from my iPhone' }); await s.w.check(); assert.equal(s.tally().voters[0].option.id, 'agree'); assert.equal(s.journal.all()[0].words, '');
  s.google.mail({ from: 'pat@example.com', subject: B.subject, html: '<div>{&quot;ballot&quot;: &quot;FARM-1&quot;, &quot;topic&quot;: &quot;weekly&quot;, &quot;vote&quot;: &quot;discuss&quot;}</div><div>โทรมาก่อนนะ</div><div class="gmail_quote">old</div>' }); await s.w.check(); assert.equal(s.tally().voters[1].option.id, 'discuss'); assert.equal(s.tally().voters[1].said.words, 'โทรมาก่อนนะ');
  assert.equal(textOf({ mimeType: 'text/plain', headers: [{ name: 'Content-Type', value: 'text/plain; charset=tis-620' }], body: { data: Buffer.from([0xb5, 0xa1, 0xc5, 0xa7]).toString('base64url') } }), 'ตกลง'); assert.equal(htmlToText('<style>x</style>a<br>b&#3585;'), 'a\nbก');
});
test('Gmail down: nothing is lost, each problem says what to do', async () => {
  const s = setup(); s.google.mail({ from: 'mo.vwtest@gmail.com', ...A });
  for (const [d, re] of [['offline', /No internet/], ['busy', /busy/], ['api-off', /press Enable/], ['signin', /connect-gmail/]]) { s.google.down = d; s.c.now += 4000e3; assert.equal((await s.w.check()).ok, false); assert.equal(s.w.status.problem.code, d); assert.match(s.w.status.problem.text, re); }
  assert.equal(s.w.status.problem.link, ''); s.google.down = 'api-off'; s.c.now += 4000e3; await s.w.check(); assert.equal(s.w.status.problem.link, 'https://console.developers.google.com/apis/api/gmail.googleapis.com/overview?project=123');
  s.google.down = ''; await s.w.check(); assert.equal(s.tally().voted, 1); assert.equal(s.google.sent.length, 1); assert.equal(s.w.status.problem, null);
});
test('alert email down: the vote is on disk and the alert is sent later, once, also after a restart', async () => {
  const s = setup(); s.google.sendDown = 500; s.google.mail({ from: 'mo.vwtest@gmail.com', ...A }); await s.w.check(); assert.equal(s.tally().voted, 1); assert.equal(s.w.status.alertProblem.code, 'busy'); s.google.sendDown = '';
  const again = setup({ dir: s.dir, google: s.google }); await again.w.check(); await again.w.check(); assert.equal(s.google.sent.length, 1); assert.equal(again.journal.all().length, 1); const third = setup({ dir: s.dir, google: s.google }); await third.w.check(); assert.equal(s.google.sent.length, 1);
});
test('an old token is renewed once', async () => { const s = setup(); await s.w.check(); s.google.expired = 'T1'; s.google.mail({ from: 'mo.vwtest@gmail.com', ...A }); assert.equal((await s.w.check()).found, 1); assert.equal(s.google.token, 2); });
test('two checks at the same time do the work once', async () => { const s = setup(); s.google.mail({ from: 'mo.vwtest@gmail.com', ...A }); await Promise.all([s.w.check(), s.w.check(), s.w.check()]); assert.equal(s.journal.all().length, 1); assert.equal(s.google.sent.length, 1); });
test('a power cut in the middle of a line loses nothing; an edited line stops the app', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vw-')); const j = openJournal(dir, 'watch'); j.add({ kind: 'vote', choice: 'agree' }); const f = path.join(dir, 'watch.jsonl'); fs.appendFileSync(f, '{"seq":2,"kind":"vo'); const k = openJournal(dir, 'watch'); assert.equal(k.half, 1); assert.equal(k.all().length, 1); k.add({ kind: 'vote', choice: 'discuss' }); assert.equal(openJournal(dir, 'watch').all().length, 2);
  fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('agree', 'other')); assert.throws(() => openJournal(dir, 'watch'), /changed at line 1/);
});
test('words from an email cannot bring code into the alert', async () => { const s = setup(); s.google.mail({ from: 'mo.vwtest@gmail.com', subject: RE, text: 'ok <img src=x onerror=alert(1)>' }); await s.w.check(); assert.ok(!s.google.sent[0].html.includes('<img')); });
test('vote files: mistakes are named, a good file next to a bad one still works', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vw-')); fs.writeFileSync(path.join(dir, 'good.json'), '\uFEFF' + JSON.stringify(VOTE())); fs.writeFileSync(path.join(dir, 'bad.json'), '{'); const twice = VOTE(); twice.voters[1].emails = ['MO.vwtest@gmail.com']; twice.id = 'X'; fs.writeFileSync(path.join(dir, 'twice.json'), JSON.stringify(twice)); fs.copyFileSync(path.join(__dirname, '../votes/example.json'), path.join(dir, 'example.json'));
  const r = loadVotes(dir); assert.deepEqual(r.votes.map((v) => v.id), ['FARM-1']); assert.equal(r.problems.length, 2); assert.match(r.problems[1], /twice/); for (const [k, v] of [['askedAt', '2026-12-25T06:00:00'], ['search', 'two words'], ['inbox', 'a@example.com, b@example.com'], ['voters', []], ['options', []]]) assert.throws(() => validate({ ...VOTE(), [k]: v }));
});
test('settings and keys: wrong values fall back, the key leaves the environment at once, logs hold no emails', () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'vw-')), 'rules.json'); fs.writeFileSync(f, '{"checkSeconds":1,"port":80,"ai":false}'); assert.deepEqual(loadRules(f), { checkSeconds: 20, checkSecondsWhenDone: 600, port: 1881, ai: false, aiModel: 'auto' });
  const env = { VOTE_WATCH_KEYS: JSON.stringify(KEYS) }; assert.deepEqual(takeKeys(env), KEYS); assert.deepEqual(env, {}); assert.equal(takeKeys({}), null); assert.equal(takeKeys({ VOTE_WATCH_KEYS: '{"client_id":"x"}' }), null);
  const dir = path.dirname(f); fs.writeFileSync(path.join(dir, '2026-01-01.jsonl'), 'old\n'); createLog(dir)('x', { from: 'mo.vwtest@gmail.com' }); assert.ok(!fs.existsSync(path.join(dir, '2026-01-01.jsonl'))); assert.ok(!fs.readFileSync(path.join(dir, fs.readdirSync(dir).find((x) => x.endsWith('.jsonl'))), 'utf8').includes('mo.vwtest'));
});
async function running(t, { google = fakeGoogle(), keys = KEYS, port = 20000 + Math.floor(Math.random() * 20000) } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vw-')); fs.mkdirSync(path.join(root, 'votes')); fs.writeFileSync(path.join(root, 'votes', 'farm.json'), JSON.stringify(VOTE())); fs.writeFileSync(path.join(root, 'rules.json'), JSON.stringify({ port, checkSeconds: 10 })); let exited = null;
  const a = await main({ root, env: keys ? { VOTE_WATCH_KEYS: JSON.stringify(keys) } : {}, fetchFn: google.fetch, exit: (c) => { exited = c; } }); t.after(() => a.stop()); const base = 'http://127.0.0.1:' + port; const post = (p, body = {}, headers = {}) => fetch(base + p, { method: 'POST', headers: { 'X-Vote-Watch': 'page', 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  return { ...a, base, post, google, root, port, exited: () => exited };
}
test('the page shows the count, and its buttons work', async (t) => {
  const r = await running(t); assert.equal((await (await r.post('/check')).json()).ok, true); r.google.mail({ from: 'mo.vwtest@gmail.com', ...A }); assert.deepEqual(await (await r.post('/check')).json(), { ok: true, found: 1, message: '' });
  const s = await (await fetch(r.base + '/state')).json(); assert.deepEqual([s.connected, s.votes[0].voted, s.votes[0].of, s.votes[0].voters[0].choice, s.votes[0].voters[1].choice], [true, 1, 2, 'A: Agree', '']); assert.equal((await (await r.post('/test-alert')).json()).ok, true); assert.equal(r.google.sent.at(-1).subject, '🔔 Vote Watch แจ้งเตือนได้แล้ว');
  r.google.sendDown = 500; const bad = await r.post('/test-alert'); assert.equal(bad.status, 503); assert.match((await bad.json()).message, /busy/); const page = await fetch(r.base + '/'); const h = await page.text(); assert.ok(!h.includes('{{') && /script-src 'nonce-/.test(page.headers.get('content-security-policy')));
  const p = await (await fetch(r.base + '/privacy')).text(); assert.ok(p.indexOf('ความเป็นส่วนตัว') < p.indexOf('<h1>Privacy') && p.includes('owner@example.com') && !p.includes('{{'));
});
test('other websites cannot read the page or press its buttons, and keys never show up', async (t) => {
  const http = require('node:http'); const r = await running(t); const raw = (headers, method = 'GET', p = '/state') => new Promise((ok) => { const q = http.request({ port: r.port, host: '127.0.0.1', path: p, method, headers }, (x) => { x.resume(); ok(x.statusCode); }); q.end(); });
  assert.equal(await raw({ Host: 'evil.example:' + r.port }), 403); assert.equal(await raw({ Host: 'localhost:' + r.port }), 200); assert.equal(await raw({ Host: '127.0.0.1:' + r.port }, 'POST', '/check'), 403); assert.equal((await r.post('/check', {}, { Origin: 'https://evil.example' })).status, 403); assert.equal((await r.post('/stop')).status, 404); assert.equal((await r.post('/assign', { row: '1', voter: 'mo' })).status, 400); assert.equal((await fetch(r.base + '/check', { method: 'DELETE' })).status, 405);
  for (const p of ['/', '/state', '/health', '/privacy']) { const x = await (await fetch(r.base + p)).text(); assert.ok(!x.includes('secret-value') && !x.includes('refresh-value'), p); } const logs = path.join(r.root, 'logs', 'app'); assert.ok(!/secret-value|refresh-value|mo\.vwtest/.test(fs.readdirSync(logs).map((f) => fs.readFileSync(path.join(logs, f), 'utf8')).join('')));
});
test('without a key the page says what to do; the stop script ends the app', async (t) => {
  const r = await running(t, { keys: null }); await r.post('/check'); const s = await (await fetch(r.base + '/state')).json(); assert.equal(s.connected, false); assert.match(s.problem.text, /connect-gmail/); assert.equal((await r.post('/test-alert')).status, 503);
  const h = await (await fetch(r.base + '/health')).json(); assert.deepEqual([h.app, h.pid], ['vote-watch', process.pid]); assert.equal((await r.post('/stop', {}, { 'X-Vote-Watch': 'script' })).status, 200); await new Promise((x) => setTimeout(x, 400)); assert.equal(r.exited(), 0); await assert.rejects(fetch(r.base + '/health'));
});
