'use strict';
const http = require('node:http');
const crypto = require('node:crypto');
const token = require('./lib/token');
const page = require('./lib/page');
const { voteEmail } = require('./lib/mail');
const MAX_BODY = 1024;
const LIMIT = { count: 40, ms: 10 * 60 * 1000 }; // presses per voter

// Clock, store and mail are passed in, so tests can fake them.
function createApp({ ballots, store, mail, secret, inbox, now = () => Date.now(), log = () => {} }) {
  const presses = new Map();
  let mailing = null;
  async function runMail() {
    if (!mail.ready || !inbox) return;
    for (const row of store.unmailed()) {
      const b = ballots.get(row.ballot);
      if (!b) continue;
      try { await mail.send(voteEmail(b, row, inbox)); store.markMailed(row.seq, new Date(now()).toISOString()); log('mail.sent', { seq: row.seq }); }
      catch (e) { log('mail.failed', { seq: row.seq, error: e.message }); return; } // the vote is safe on disk; tried again later
    }
  }
  function flushMail() { mailing = (mailing || Promise.resolve()).then(runMail); return mailing; }
  function send(res, code, type, body, nonce) {
    res.writeHead(code, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" + (nonce ? "; script-src 'nonce-" + nonce + "'" : '') });
    res.end(body);
  }
  const html = (res, code, body, nonce) => send(res, code, 'text/html', body, nonce);
  const json = (res, code, obj) => send(res, code, 'application/json', JSON.stringify(obj));
  function readBody(req) {
    return new Promise((ok, no) => {
      let size = 0; const parts = [];
      req.on('data', (c) => { size += c.length; if (size > MAX_BODY) { no(new Error('big')); req.resume(); } else parts.push(c); });
      req.on('end', () => ok(Buffer.concat(parts).toString('utf8'))); req.on('error', no);
    });
  }
  function tooMany(key) {
    const t = now(); const list = (presses.get(key) || []).filter((x) => t - x < LIMIT.ms);
    list.push(t); presses.set(key, list); return list.length > LIMIT.count;
  }
  async function handle(req, res) {
    const p = new URL(req.url, 'http://x').pathname.split('/').filter(Boolean);
    if (p[0] !== 'v') return html(res, 404, page.messagePage('ไม่พบหน้านี้', 'Page not found'));
    if (p.length === 2 && p[1] === 'health') return json(res, 200, { ok: true });
    if (p.length === 3 && p[1] === 'privacy' && ballots.has(p[2]) && req.method === 'GET') return html(res, 200, page.privacyPage(ballots.get(p[2])));
    const ballot = p.length === 4 ? ballots.get(p[1]) : null;
    const voter = ballot && ballot.voters.find((v) => v.id === p[2]);
    // Same answer for every kind of wrong link, so nobody learns which names exist.
    if (!voter || !token.check(secret, ballot.id, voter.id, p[3])) return req.method === 'POST' ? json(res, 404, { ok: false, message: 'ลิงก์นี้ใช้ไม่ได้' }) : html(res, 404, page.messagePage('ลิงก์นี้ใช้ไม่ได้', 'กรุณาเปิดจากอีเมลที่ได้รับอีกครั้ง'));
    const closed = now() >= Date.parse(ballot.closesAt);
    if (req.method === 'GET') { // Opening the link never votes: mail scanners open links too.
      const nonce = crypto.randomBytes(16).toString('base64');
      return html(res, 200, page.votePage(ballot, voter, store.latest(ballot.id, voter.id), closed, nonce), nonce);
    }
    if (req.method !== 'POST') return json(res, 405, { ok: false, message: 'ใช้ไม่ได้' });
    if (!/^application\/json/i.test(req.headers['content-type'] || '')) return json(res, 415, { ok: false, message: 'ข้อมูลไม่ถูกต้อง' });
    let body; try { body = JSON.parse(await readBody(req)); } catch { return json(res, 400, { ok: false, message: 'ข้อมูลไม่ถูกต้อง' }); }
    if (closed) return json(res, 403, { ok: false, message: 'ปิดโหวตแล้ว' });
    if (tooMany(ballot.id + '/' + voter.id)) return json(res, 429, { ok: false, message: 'กดบ่อยเกินไป กรุณารอสักครู่' });
    const q = body && ballot.questions.find((x) => x.id === body.question);
    if (!q || !q.options.some((o) => o.id === body.choice)) return json(res, 400, { ok: false, message: 'ไม่มีคำตอบนี้' });
    const at = new Date(now()).toISOString();
    const row = store.latest(ballot.id, voter.id)[q.id] === body.choice ? null : store.add({ ballot: ballot.id, voter: voter.id, question: q.id, choice: body.choice, at });
    if (row) { log('vote.saved', { seq: row.seq, ballot: ballot.id }); flushMail(); }
    return json(res, 200, { ok: true, time: new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit' }).format(new Date(now())) });
  }
  const server = http.createServer((req, res) => handle(req, res).catch((e) => { log('error', { error: e.message }); if (!res.headersSent) json(res, 500, { ok: false, message: 'ระบบขัดข้อง กรุณากดอีกครั้ง' }); }));
  server.requestTimeout = 15000;
  return { server, flushMail };
}
module.exports = { createApp };
