'use strict';
// A file that only grows. Each line holds the fingerprint of the line before it,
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
// A power cut can leave half a line at the end. It was never counted, so it is set aside in a .half file.
function cutHalfLine(file) {
  if (!fs.existsSync(file)) return false;
  const text = fs.readFileSync(file, 'utf8');
  if (!text || text.endsWith('\n')) return false;
  const end = text.lastIndexOf('\n') + 1;
  fs.appendFileSync(file + '.half', text.slice(end) + '\n');
  fs.truncateSync(file, Buffer.byteLength(text.slice(0, end)));
  return true;
}
// A second small file remembers which rows are finished (their email is sent).
function openJournal(dir, name, doneName = name + '-done') {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, name + '.jsonl');
  const doneFile = path.join(dir, doneName + '.jsonl');
  const half = [file, doneFile].filter(cutHalfLine).length;
  const rows = readLines(file);
  const v = verify(rows);
  if (!v.ok) throw new Error(name + '.jsonl was changed at line ' + v.line + '. The service will not start.');
  const done = new Set(readLines(doneFile).map((m) => m.seq));
  return {
    half,
    add(data) {
      const row = { seq: rows.length + 1, ...data, prev: rows.length ? rows[rows.length - 1].hash : '' };
      row.hash = hashOf(row);
      append(file, row); // saved on disk first, then counted
      rows.push(row);
      return row;
    },
    all: () => rows.slice(),
    waiting: () => rows.filter((r) => !done.has(r.seq)),
    markDone(seq, at) { append(doneFile, { seq, at }); done.add(seq); },
  };
}
module.exports = { openJournal, verify, readLines };
