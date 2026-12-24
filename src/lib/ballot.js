'use strict';
const fs = require('node:fs');
const path = require('node:path');
const ID = /^[a-z0-9][a-z0-9_-]{0,40}$/i;

function validate(b) {
  const bad = (m) => { throw new Error('Ballot ' + (b && b.id) + ': ' + m); };
  if (!b || !ID.test(b.id || '')) bad('id must be letters, numbers, - or _');
  if (Number.isNaN(Date.parse(b.closesAt)) || !/(Z|[+-]\d\d:\d\d)$/.test(b.closesAt)) bad('closesAt needs a date, time and time zone');
  if (b.accent && !/^#[0-9a-f]{6}$/i.test(b.accent)) bad('accent must look like #2f6b4f');
  const unique = (list, what) => {
    if (!Array.isArray(list) || !list.length) bad(what + ' is empty');
    const seen = new Set();
    for (const x of list) {
      if (!ID.test(x.id || '') || seen.has(x.id)) bad(what + ' has a bad or repeated id: ' + x.id);
      seen.add(x.id);
    }
  };
  unique(b.voters, 'voters');
  unique(b.questions, 'questions');
  for (const q of b.questions) unique(q.options, 'options of ' + q.id);
  return b;
}
function loadAll(dir) {
  const map = new Map();
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.json'))) {
    const b = validate(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
    if (map.has(b.id)) throw new Error('Two ballot files use the id ' + b.id);
    map.set(b.id, b);
  }
  return map;
}
module.exports = { validate, loadAll };
