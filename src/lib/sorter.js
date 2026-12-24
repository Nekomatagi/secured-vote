'use strict';
// Decides what one email means for a vote. No network here, so it is easy to test.
// Plain code decides who voted and for what. The AI never does.

const norm = (s) => String(s || '').normalize('NFC').replace(/\s+/g, ' ').trim();
const REPLY = /^((re|fw|fwd|ตอบกลับ|ส่งต่อ)\s*:\s*)+/i;
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ---------- who sent it ----------

// The real address is the last <...>: a name can hold a fake one before it.
function address(from) {
  const all = [...String(from || '').matchAll(/<([^<>\s]+@[^<>\s]+)>/g)];
  const plain = /[^\s<>"(),;:]+@[^\s<>"(),;:]+/.exec(String(from || ''));
  return (all.length ? all[all.length - 1][1] : plain ? plain[0] : '').toLowerCase();
}
// Gmail ignores dots and everything after "+".
function canonical(mail) {
  const [user, host] = String(mail || '').toLowerCase().split('@');
  if (!host) return '';
  return host === 'gmail.com' || host === 'googlemail.com' ? user.split('+')[0].replace(/\./g, '') + '@gmail.com' : user + '@' + host;
}
const same = (a, b) => Boolean(canonical(a)) && canonical(a) === canonical(b);
const voterOf = (vote, mail) => vote.voters.find((v) => v.emails.some((e) => same(e, mail)));

// Google checks who really sent an email and writes the result in the first header of this kind.
// My own emails have no such check: Gmail marks them SENT, and only my account can do that.
function proven(m, owner) {
  if (same(m.from, owner)) return m.labels.includes('SENT');
  const first = m.auth[0] || '';
  if (!/^\s*mx\.google\.com\s*;/i.test(first)) return false;
  const host = m.from.split('@')[1];
  const dmarc = /\bdmarc=pass\b[^;]*?\bheader\.from=([^\s;]+)/i.exec(first);
  if (dmarc && dmarc[1].toLowerCase() === host) return true;
  return [...first.matchAll(/\bdkim=pass\b[^;]*?\bheader\.[id]=([^\s;]+)/gi)].some((k) => k[1].toLowerCase().replace(/^.*@/, '') === host);
}

// ---------- what it says ----------

function readSubject(vote, subject) {
  const full = norm(subject); const base = full.replace(REPLY, '');
  const starts = (x) => base.toLowerCase().startsWith(norm(x).toLowerCase());
  const letter = new RegExp('^' + escapeRe(norm(vote.voteSubject)) + '\\s*:\\s*([A-Z])\\s*:', 'i').exec(base);
  return { about: starts(vote.voteSubject) || starts(vote.askSubject), reply: base !== full, letter: letter ? letter[1].toUpperCase() : '' };
}
// Only the words the person wrote: no quoted email below, no "Sent from my iPhone".
function ownWords(text) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n'); const out = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].trim();
    if (l.startsWith('>') || /^_{10,}$/.test(l) || l === '--' || /^-{2,}\s*(original message|forwarded message|ข้อความต้นฉบับ|ข้อความที่ส่งต่อ)/i.test(l)) break;
    if (/^(from|จาก)\s*:/i.test(l) && lines.slice(i + 1, i + 5).some((x) => /^\s*(sent|date|to|subject|ส่ง|วันที่|ถึง|เรื่อง)\s*:/i.test(x))) break;
    if (/^(on\s|ในวันที่|เมื่อ|วันที่)/i.test(l) && /(wrote|เขียนว่า|เขียน)\s*:\s*$/i.test(lines.slice(i, i + 3).map((x) => x.trim()).join(' ').replace(/(wrote|เขียนว่า|เขียน)\s*:.*$/i, '$1:'))) break;
    if (/^(sent from my|sent from gmail|get outlook for|ส่งจาก)/i.test(l)) continue;
    out.push(lines[i]);
  }
  return out.join('\n').trim();
}
// The button writes the vote as JSON. Phones may turn "straight" quotes into curly ones.
function findJson(text) {
  const m = /\{[^{}]*ballot[^{}]*\}/.exec(String(text || '').replace(/[\u201C\u201D\u201E\u201F\u2033]/g, '"').replace(/\u00A0/g, ' '));
  if (!m) return { json: null, rest: String(text || '').trim() };
  let json = null; try { json = JSON.parse(m[0]); } catch { json = null; }
  const start = m.index; // the replacements above keep every length, so the position is right
  return { json, rest: (text.slice(0, start) + text.slice(start + m[0].length)).trim() };
}
// "A", "ตกลง" or "A: ตกลงครับ" is as clear as the button. Anything longer is words, not a vote.
function exactAnswer(vote, words) {
  const flat = (s) => norm(s).toLowerCase().replace(/[\s.,:;!()'"\u201C\u201D-]+/g, '');
  let w = flat(words); const polite = /(นะ)?(ครับผม|ครับ|คับ|ค้าบ|ค่ะ|คะ|จ้า|จ้ะ|จ๊ะ)$/;
  while (polite.test(w)) w = w.replace(polite, '');
  return vote.options.find((o) => [o.letter, o.th, o.en, o.letter + o.th, o.letter + o.en].some((x) => flat(x) === w)) || null;
}

// ---------- the decision ----------

// First look, from the subject only. Emails about anything else are never opened.
const wants = (vote, m) => readSubject(vote, m.subject).about;
// Returns null (nothing for this vote) or { kind: vote | words | unsure | test, ... }
function sort(vote, owner, m) {
  const s = readSubject(vote, m.subject); const mine = same(m.from, owner); const voter = voterOf(vote, m.from);
  const { json, rest } = findJson(ownWords(m.text));
  const byJson = json && json.ballot === vote.id ? vote.options.find((o) => o.id === json.vote) : null;
  const byLetter = s.letter && !s.reply ? vote.options.find((o) => o.letter === s.letter) : null;
  const words = rest.slice(0, 1000); const who = voter ? voter.id : '';
  let choice = byJson || byLetter; let how = 'button';
  if (choice && byJson && byLetter && byJson !== byLetter) return mine ? null : { kind: 'unsure', reason: 'mixed', voter: who, choice: '', words: m.text.trim().slice(0, 1000), from: m.from };
  if (!choice && !mine) { choice = exactAnswer(vote, words); how = 'words'; }
  if (choice && mine) return { kind: 'test', choice: choice.id };
  if (mine) return null; // my own replies
  if (!proven(m, owner)) return { kind: 'unsure', reason: 'sender', voter: who, choice: choice ? choice.id : '', words, from: m.from };
  if (!voter) return { kind: 'unsure', reason: 'address', voter: '', choice: choice ? choice.id : '', words, from: m.from };
  if (choice) return { kind: 'vote', voter: who, choice: choice.id, how, words };
  if (/^(fw|fwd|ส่งต่อ)\s*:/i.test(norm(m.subject)) && !words) return null;
  return { kind: 'words', voter: who, words };
}

// ---------- the count ----------

// Each voter's latest vote counts. "assign" rows are the owner saying whose vote an unsure one is.
function tally(vote, rows) {
  const mine = rows.filter((r) => r.vote === vote.id); const given = new Map();
  for (const r of mine) if (r.kind === 'assign') given.set(r.ref, r.voter);
  const time = (a, b) => Date.parse(a.at) - Date.parse(b.at) || a.seq - b.seq;
  const voters = vote.voters.map((v) => {
    const last = mine.filter((r) => r.choice && ((r.kind === 'vote' && r.voter === v.id) || (r.kind === 'unsure' && given.get(r.seq) === v.id))).sort(time).pop();
    const said = mine.filter((r) => r.words && ((r.voter === v.id && r.kind !== 'unsure') || given.get(r.seq) === v.id)).sort(time).pop();
    return { voter: v, option: last ? vote.options.find((o) => o.id === last.choice) : null, at: last ? last.at : null, said: said || null };
  });
  const voted = voters.filter((v) => v.option).length;
  const counts = vote.options.map((o) => ({ option: o, count: voters.filter((v) => v.option === o).length }));
  return { voters, voted, of: voters.length, done: voted === voters.length, counts, unsure: mine.filter((r) => r.kind === 'unsure' && !given.has(r.seq)) };
}
module.exports = { sort, wants, tally, address, canonical, same, proven, ownWords, findJson, exactAnswer, readSubject, norm };
