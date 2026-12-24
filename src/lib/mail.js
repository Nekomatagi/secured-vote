'use strict';
// Gmail API with OAuth (scope gmail.send), like Buyee Watch. Keys live only in .env inside the VM.
const crypto = require('node:crypto');
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const clean = (s) => String(s).replace(/[\r\n]+/g, ' ');
const wrap = (s) => s.replace(/.{76}/g, '$&\r\n');
// One encoded word may hold 75 characters, so long Thai subjects are split on whole letters.
function encodeSubject(s) {
  const words = []; let cur = '';
  for (const ch of clean(s)) { if (Buffer.byteLength(cur + ch) > 42) { words.push(cur); cur = ''; } cur += ch; }
  if (cur) words.push(cur);
  return words.map((w) => '=?UTF-8?B?' + b64(w) + '?=').join('\r\n ');
}
function buildRaw({ from, to, subject, text, html }) {
  const head = ['From: ' + clean(from), 'To: ' + clean(to), 'Subject: ' + encodeSubject(subject), 'MIME-Version: 1.0'];
  const part = (type, body) => ['Content-Type: ' + type + '; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', wrap(b64(body))];
  if (!html) return [...head, ...part('text/plain', text)].join('\r\n');
  const edge = 'sv_' + crypto.randomBytes(12).toString('hex');
  return [...head, 'Content-Type: multipart/alternative; boundary="' + edge + '"', '', '--' + edge, ...part('text/plain', text), '--' + edge, ...part('text/html', html), '--' + edge + '--', ''].join('\r\n');
}
function gmail(env, fetchFn = fetch) {
  const ready = Boolean(env.GMAIL_ADDRESS && env.GMAIL_CLIENT_ID && env.GMAIL_CLIENT_SECRET && env.GMAIL_REFRESH_TOKEN);
  return {
    ready,
    async send(msg) {
      if (!ready) throw new Error('Gmail keys are not set');
      const t = await fetchFn('https://oauth2.googleapis.com/token', {
        method: 'POST', signal: AbortSignal.timeout(15000),
        body: new URLSearchParams({ client_id: env.GMAIL_CLIENT_ID, client_secret: env.GMAIL_CLIENT_SECRET, refresh_token: env.GMAIL_REFRESH_TOKEN, grant_type: 'refresh_token' }),
      });
      if (!t.ok) throw new Error('Google sign-in failed: HTTP ' + t.status);
      const { access_token: token } = await t.json();
      const raw = Buffer.from(buildRaw({ from: env.GMAIL_ADDRESS, ...msg })).toString('base64url');
      const r = await fetchFn('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
        method: 'POST', signal: AbortSignal.timeout(15000), headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ raw }),
      });
      if (!r.ok) throw new Error('Gmail did not take the email: HTTP ' + r.status);
    },
  };
}
// The email the owner gets: the body is only JSON.
function voteEmail(ballot, row, inbox) {
  const voter = ballot.voters.find((v) => v.id === row.voter);
  const q = ballot.questions.find((x) => x.id === row.question);
  const o = q && q.options.find((x) => x.id === row.choice);
  const json = { ballot: row.ballot, seq: row.seq, voter: row.voter, voter_name: voter ? voter.name : row.voter, question: row.question, question_text: q ? q.text : '', vote: row.choice, vote_text: o ? o.text : '', at: row.at, prev: row.prev, hash: row.hash };
  return { to: inbox, subject: '[vote] ' + row.ballot + ' · ' + json.voter_name + ' · ' + json.vote_text, text: JSON.stringify(json, null, 2) };
}
module.exports = { gmail, buildRaw, voteEmail };
