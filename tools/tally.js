'use strict';
// npm run tally -- example-1
const path = require('node:path');
const { loadEnv } = require('../src/env'); const { loadAll } = require('../src/lib/ballot'); const { readLines, verify } = require('../src/lib/store');
const env = loadEnv(); const b = loadAll(env.BALLOT_DIR).get(process.argv[2]);
if (!b) { console.error('Ballot not found: ' + process.argv[2]); process.exit(1); }
const rows = readLines(path.join(env.DATA_DIR, 'votes.jsonl')); const v = verify(rows);
console.log(v.ok ? 'Vote file check: OK (' + v.count + ' lines)' : 'Vote file check: CHANGED at line ' + v.line);
for (const q of b.questions) {
  console.log('\n' + q.text);
  const last = {}; for (const r of rows) if (r.ballot === b.id && r.question === q.id) last[r.voter] = r.choice;
  for (const o of q.options) { const who = b.voters.filter((x) => last[x.id] === o.id).map((x) => x.name); console.log('  ' + who.length + '  ' + o.text + (who.length ? '  (' + who.join(', ') + ')' : '')); }
  const none = b.voters.filter((x) => !last[x.id]).map((x) => x.name); if (none.length) console.log('  –  not yet: ' + none.join(', '));
}
if (!v.ok) process.exit(2);
