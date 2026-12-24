'use strict';
// Votes from the web page. Only ever added, never changed (see journal.js).
const { openJournal, verify, readLines } = require('./journal');

function open(dir) {
  const j = openJournal(dir, 'votes', 'mailed');
  return {
    add: ({ ballot, voter, question, choice, at }) => j.add({ ballot, voter, question, choice, at }),
    latest(ballot, voter) {
      const out = {};
      for (const r of j.all()) if (r.ballot === ballot && r.voter === voter) out[r.question] = r.choice;
      return out;
    },
    unmailed: j.waiting,
    markMailed: j.markDone,
    all: j.all,
  };
}
module.exports = { open, verify, readLines };
