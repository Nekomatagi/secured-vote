'use strict';
// The page at http://127.0.0.1:1881. Only this PC can open it.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { label } = require('./alert');
const PAGE = fs.readFileSync(path.join(__dirname, '..', 'console.html'), 'utf8');
const PRIVACY = fs.readFileSync(path.join(__dirname, '..', 'privacy.html'), 'utf8');

function createConsole({ watcher, version, port, address = '', now = Date.now, log = () => {}, stop = () => {}, onCheck = () => {} }) {
  const hosts = new Set(['127.0.0.1:' + port, 'localhost:' + port]);
  function send(res, code, type, body, nonce) {
    res.writeHead(code, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Resource-Policy': 'same-origin',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" + (nonce ? "; script-src 'nonce-" + nonce + "'" : '') });
    res.end(body);
  }
  const json = (res, code, obj) => send(res, code, 'application/json', JSON.stringify(obj));
  const iso = (t) => (t ? new Date(t).toISOString() : null);
  function state() {
    const { votes, problems } = watcher.results(); const s = watcher.status;
    const reading = (ai, vote) => { const o = ai && vote.options.find((x) => x.id === ai.sounds); return ai ? { sounds: o ? label(o, 'en') : 'not clear', en: ai.en } : null; };
    return {
      version, now: iso(now()), address, connected: Boolean(address), lastOk: iso(s.lastOk), problem: s.problem, alertProblem: s.alertProblem, files: problems,
      votes: votes.map(({ vote, tally, ai }) => ({
        id: vote.id, title: vote.title, askedAt: vote.askedAt, voted: tally.voted, of: tally.of, done: tally.done,
        counts: tally.counts.map((c) => ({ label: label(c.option, 'en'), name: c.option.en, count: c.count })),
        voters: tally.voters.map((v) => ({ id: v.voter.id, name: v.voter.en, choice: v.option ? label(v.option, 'en') : '', at: v.at, words: v.said ? v.said.words : '', ai: v.said ? reading(ai(v.said.seq), vote) : null })),
        unsure: tally.unsure.map((r) => { const o = vote.options.find((x) => x.id === r.choice); return { row: r.seq, reason: r.reason, from: r.from, voter: r.voter, choice: o ? label(o, 'en') : '', words: r.words || '', at: r.at }; }),
      })),
    };
  }
  function readBody(req) {
    return new Promise((ok, no) => {
      const parts = []; let size = 0;
      req.on('data', (c) => { size += c.length; if (size > 2048) { no(new Error('too big')); req.resume(); } else parts.push(c); });
      req.on('end', () => { try { ok(JSON.parse(Buffer.concat(parts).toString('utf8') || '{}')); } catch (e) { no(e); } }); req.on('error', no);
    });
  }
  async function handle(req, res) {
    // Another website in the browser must not be able to read this page or press its buttons.
    if (!hosts.has(req.headers.host)) return json(res, 403, { ok: false, message: 'Not allowed' });
    const url = new URL(req.url, 'http://x').pathname;
    if (req.method === 'GET') {
      if (url === '/health') return json(res, 200, { app: 'vote-watch', version, pid: process.pid, connected: Boolean(address), problem: watcher.status.problem ? watcher.status.problem.code : '' });
      if (url === '/state') return json(res, 200, state());
      if (url === '/privacy') return send(res, 200, 'text/html', PRIVACY.split('{{ADDRESS}}').join(address || 'Pliw'));
      if (url === '/') { const nonce = crypto.randomBytes(16).toString('base64'); return send(res, 200, 'text/html', PAGE.split('{{NONCE}}').join(nonce), nonce); }
      return json(res, 404, { ok: false, message: 'Not found' });
    }
    if (req.method !== 'POST') return json(res, 405, { ok: false, message: 'Not allowed' });
    const origin = req.headers.origin;
    if (!['page', 'script'].includes(req.headers['x-vote-watch']) || (origin && !hosts.has(origin.replace(/^http:\/\//, '')))) return json(res, 403, { ok: false, message: 'Not allowed' });
    if (url === '/check') { const r = await watcher.check(); onCheck(); return json(res, r.ok ? 200 : 503, { ok: r.ok, found: r.found, message: r.ok ? '' : watcher.status.problem.text }); }
    if (url === '/test-alert') {
      try { await watcher.testAlert(); log('test.alert'); return json(res, 200, { ok: true }); }
      catch (e) { log('test.alert.failed', { error: e.message }); return json(res, 503, { ok: false, message: watcher.problem(e).text }); }
    }
    if (url === '/assign') {
      const b = await readBody(req).catch(() => null);
      return b && Number.isInteger(b.row) && typeof b.voter === 'string' && watcher.assign(b.row, b.voter) ? json(res, 200, { ok: true }) : json(res, 400, { ok: false, message: 'That did not work. Load the page again.' });
    }
    if (url === '/stop' && req.headers['x-vote-watch'] === 'script') { json(res, 200, { ok: true }); log('stop'); setTimeout(stop, 50); return undefined; }
    return json(res, 404, { ok: false, message: 'Not found' });
  }
  const server = http.createServer((req, res) => handle(req, res).catch((e) => { log('page.error', { error: e.message }); if (!res.headersSent) json(res, 500, { ok: false, message: 'Something broke. Press again.' }); }));
  server.requestTimeout = 15000;
  return { server, state };
}
module.exports = { createConsole };
