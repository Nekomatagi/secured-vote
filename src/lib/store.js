'use strict';
// Votes are only ever added, never changed. Each line holds the fingerprint of the line before it,
// so an edited or removed line in the middle is found by verify().
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const hashOf = (row) => { const { hash, ...rest } = row; return crypto.createHash('sha256').update(JSON.stringify(rest)).digest('hex'); };

function readLines(file) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
}
function verify(rows) {
  let prev = '';
  for (const [i, r] of rows.entries()) {
    if (r.seq !== i + 1 || r.prev !== prev || r.hash !== hashOf(r)) return { ok: false, line: i + 1 };
    prev = r.hash;
  }
  return { ok: true, count: rows.length };
}
function append(file, row) {
  const fd = fs.openSync(file, 'a', 0o600);
  try { fs.writeSync(fd, JSON.stringify(row) + '\n'); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
}
function open(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, 'votes.jsonl');
  const mailedFile = path.join(dir, 'mailed.jsonl');
  const rows = readLines(file);
  const v = verify(rows);
  if (!v.ok) throw new Error('votes.jsonl was changed at line ' + v.line + '. The service will not start.');
  const mailed = new Set(readLines(mailedFile).map((m) => m.seq));
  return {
    add({ ballot, voter, question, choice, at }) {
      const row = { seq: rows.length + 1, ballot, voter, question, choice, at, prev: rows.length ? rows[rows.length - 1].hash : '' };
      row.hash = hashOf(row);
      append(file, row); // saved on disk first, then counted
      rows.push(row);
      return row;
    },
    latest(ballot, voter) {
      const out = {};
      for (const r of rows) if (r.ballot === ballot && r.voter === voter) out[r.question] = r.choice;
      return out;
    },
    unmailed: () => rows.filter((r) => !mailed.has(r.seq)),
    markMailed(seq, at) { append(mailedFile, { seq, at }); mailed.add(seq); },
    all: () => rows.slice(),
  };
}
module.exports = { open, verify, readLines };
