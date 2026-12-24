'use strict';
// Looks in Gmail for new votes, saves them on disk, then sends the alerts.
// Everything outside (Gmail, AI, clock, files) is passed in, so tests can fake it.
const { sort, wants, tally, same } = require('./sorter');
const alert = require('./alert');
const HELP = {
  nokeys: 'Gmail is not connected yet. Double-click connect-gmail.cmd.',
  signin: 'The Google sign-in has ended. Double-click connect-gmail.cmd.',
  scope: 'One Gmail permission is missing. Double-click connect-gmail.cmd and tick both boxes.',
  'api-off': 'Gmail is switched off for this key. Open the link and press Enable.',
  offline: 'No internet right now. I keep trying. No vote gets lost: they wait in Gmail.',
  busy: 'Gmail is busy. I try again soon.',
  other: 'Gmail gave an error. I try again soon.',
};

function createWatcher({ load, gmail, journal, ai, now = Date.now, log = () => {} }) {
  const looked = new Set(); // emails that need no second look
  const status = { lastTry: null, lastOk: null, problem: null, alertProblem: null };
  const iso = (t) => new Date(t).toISOString();
  const query = (v) => 'subject:' + v.search + ' after:' + Math.floor(Date.parse(v.askedAt) / 1000 - 3600);
  const problem = (e) => { const code = HELP[e.code] ? e.code : 'other'; return { code, text: HELP[code], link: e.link || '' }; };
  for (const r of journal.all()) if (r.mail) looked.add(r.vote + '/' + r.mail);

  async function look() {
    const found = [];
    for (const vote of load().votes) {
      if (!same(vote.inbox, gmail.address)) continue; // votes for another mailbox
      for (const id of (await gmail.search(query(vote))).reverse()) { // oldest first
        const key = vote.id + '/' + id; if (looked.has(key)) continue;
        const head = await gmail.headers(id);
        if (head.labels.includes('DRAFT')) continue; // not sent yet: look again next time
        const what = wants(vote, head) ? sort(vote, gmail.address, await gmail.open(id)) : null;
        if (what) {
          const row = journal.add({ vote: vote.id, ...what, mail: id, at: iso(head.at || now()), seen: iso(now()) });
          found.push(row); log('found', { vote: vote.id, kind: row.kind, voter: row.voter, choice: row.choice, reason: row.reason });
        }
        looked.add(key);
      }
    }
    return found;
  }
  const upTo = (row) => journal.all().filter((r) => r.seq <= row.seq);
  async function sendAlerts() {
    const votes = load().votes;
    for (const row of journal.waiting()) {
      const vote = votes.find((v) => v.id === row.vote);
      const earlier = vote && row.kind === 'vote' ? tally(vote, upTo(row).filter((r) => r !== row)).voters.find((v) => v.voter.id === row.voter) : null;
      const before = earlier && earlier.option ? earlier.option.id : null;
      const plain = !row.words || row.how === 'words'; // nothing to explain: a button press, or a reply of just "A"
      const repeated = row.kind === 'vote' && before === row.choice && plain;
      if (!vote || repeated || !['vote', 'words', 'unsure', 'test'].includes(row.kind)) { journal.markDone(row.seq, iso(now())); continue; }
      let read = journal.all().find((r) => r.kind === 'ai' && r.ref === row.seq) || null;
      if (!read && !plain && ai && (row.kind === 'words' || row.kind === 'vote')) {
        const a = await ai.read(vote, row.words);
        if (a) read = journal.add({ vote: vote.id, kind: 'ai', ref: row.seq, sounds: a.sounds, en: a.en, model: a.model, at: iso(now()) });
      }
      await gmail.send({ to: gmail.address, ...alert.build(vote, row, tally(vote, upTo(row)), { before, ai: read }) });
      journal.markDone(row.seq, iso(now())); log('alert.sent', { row: row.seq, kind: row.kind });
    }
  }
  async function run() {
    status.lastTry = now(); let found = [];
    if (!gmail) { status.problem = problem({ code: 'nokeys' }); return { ok: false, found: 0 }; }
    try { found = await look(); status.lastOk = now(); status.problem = null; }
    catch (e) { status.problem = problem(e); log('look.failed', { code: e.code || 'other', error: e.message }); }
    try { await sendAlerts(); status.alertProblem = null; } // the votes are on disk already: a failed alert is sent later
    catch (e) { status.alertProblem = problem(e); log('alert.failed', { code: e.code || 'other', error: e.message }); }
    return { ok: !status.problem, found: found.length };
  }
  // One at a time: a second call waits for the first and gets the same result.
  let busy = null;
  const check = () => busy || (busy = run().finally(() => { busy = null; }));

  // The owner says whose vote an unsure one is ('' = nobody's).
  function assign(ref, voter) {
    const row = journal.all().find((r) => r.seq === ref && r.kind === 'unsure'); const vote = row && load().votes.find((v) => v.id === row.vote);
    if (!vote || (voter !== '' && !vote.voters.some((v) => v.id === voter)) || !tally(vote, journal.all()).unsure.includes(row)) return false;
    const a = journal.add({ vote: vote.id, kind: 'assign', ref, voter, at: iso(now()) }); journal.markDone(a.seq, iso(now())); log('assigned', { row: ref, voter });
    return true;
  }
  function results() {
    const rows = journal.all(); const { votes, problems } = load();
    return { problems, votes: votes.map((vote) => ({ vote, tally: tally(vote, rows), ai: (seq) => rows.find((r) => r.kind === 'ai' && r.ref === seq) || null })) };
  }
  const allDone = () => { const { votes } = results(); return votes.length > 0 && votes.every((v) => v.tally.done && !v.tally.unsure.length); };
  const testAlert = () => { if (!gmail) throw Object.assign(new Error('Gmail is not connected'), { code: 'nokeys' }); return gmail.send({ to: gmail.address, ...alert.testAlert(iso(now())) }); };
  return { check, assign, results, allDone, testAlert, status, problem };
}
module.exports = { createWatcher, HELP };
