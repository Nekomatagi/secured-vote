'use strict';
// One file per email vote, in the votes folder. A new file is picked up by itself.
const fs = require('node:fs');
const path = require('node:path');
const ID = /^[a-z0-9][a-z0-9_-]{0,40}$/i;
const MAIL = /^[^@\s,<>]+@[^@\s,<>]+$/;

function validate(v) {
  const bad = (m) => { throw new Error('Vote ' + ((v && v.id) || '?') + ': ' + m); };
  const both = (x, what) => { if (!x || !x.th || !x.en) bad(what + ' needs "th" and "en"'); };
  const unique = (list, what) => { if (new Set(list).size !== list.length) bad(what + ' is used twice'); };
  if (!v || !ID.test(v.id || '')) bad('id must be letters, numbers, - or _');
  if (!ID.test(v.topic || '')) bad('topic must be letters, numbers, - or _');
  if (!/^[\p{L}\p{N}_-]{2,30}$/u.test(v.search || '')) bad('search must be one word from the subject');
  if (Number.isNaN(Date.parse(v.askedAt)) || !/(Z|[+-]\d\d:\d\d)$/.test(v.askedAt)) bad('askedAt needs a date, time and time zone');
  if (!MAIL.test(v.inbox || '')) bad('inbox must be one email address');
  if (!v.askSubject || !v.voteSubject) bad('askSubject and voteSubject are needed');
  both(v.title, 'title');
  if (!Array.isArray(v.options) || v.options.length < 2) bad('it needs two or more options');
  for (const o of v.options) { if (!ID.test(o.id || '') || !/^[A-Z]$/.test(o.letter || '')) bad('every option needs an id and one letter A-Z'); both(o, 'option ' + o.id); }
  if (!Array.isArray(v.voters) || !v.voters.length) bad('voters is empty');
  for (const p of v.voters) {
    if (!ID.test(p.id || '')) bad('every voter needs an id'); both(p, 'voter ' + p.id);
    if (!Array.isArray(p.emails) || !p.emails.length || !p.emails.every((e) => MAIL.test(e))) bad('voter ' + p.id + ' needs one or more email addresses');
  }
  unique(v.options.map((o) => o.id), 'an option id'); unique(v.options.map((o) => o.letter), 'an option letter');
  unique(v.voters.map((p) => p.id), 'a voter id'); unique(v.voters.flatMap((p) => p.emails.map((e) => e.toLowerCase())), 'a voter email');
  return v;
}
// A broken file never stops the others: it is reported on the page.
function loadVotes(dir) {
  const votes = []; const problems = [];
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'example.json').sort() : [];
  for (const f of files) {
    try {
      const v = validate(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8').replace(/^\uFEFF/, '')));
      if (votes.some((x) => x.id === v.id)) throw new Error('another file already uses the id ' + v.id);
      votes.push(v);
    } catch (e) { problems.push(f + ': ' + e.message); }
  }
  return { votes: votes.sort((a, b) => Date.parse(b.askedAt) - Date.parse(a.askedAt)), problems };
}
module.exports = { validate, loadVotes };
