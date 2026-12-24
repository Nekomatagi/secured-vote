'use strict';
// npm run invite -- example-1          saves previews in data/preview, sends nothing
// npm run invite -- example-1 --send   emails each voter their own link
const fs = require('node:fs'); const path = require('node:path');
const { loadEnv } = require('../src/env'); const { loadAll } = require('../src/lib/ballot'); const { sign } = require('../src/lib/token'); const { gmail } = require('../src/lib/mail'); const { esc, when } = require('../src/lib/page');
function invite(b, v, url) {
  const F = "font-family:'Sarabun','Noto Sans Thai','Leelawadee UI',Thonburi,Tahoma,sans-serif;"; const a = b.accent || '#2f6b4f';
  const p = (t, s = '') => `<p style="margin:0 0 14px;${F}font-size:16px;line-height:1.7;color:#1d2a24;${s}">${t}</p>`;
  return { to: v.email, subject: b.title + ' · ' + b.org,
    text: `สวัสดี ${v.name}\n\n${b.org}: ${b.title}\nโหวตได้ถึง ${when(b.closesAt)}\n\nเปิดใบโหวตของคุณ:\n${url}\n\nลิงก์นี้เป็นของคุณคนเดียว อย่าส่งต่อ\n`,
    html: `<div style="background:#f3f6f4;padding:20px 10px"><div style="max-width:560px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden"><div style="background:${a};padding:24px 26px;color:#fff;${F}font-size:22px;font-weight:700;line-height:1.5"><span style="font-size:14px;font-weight:400">${esc(b.org)}</span><br>${esc(b.title)}</div><div style="padding:26px">${p('สวัสดี ' + esc(v.name))}${p('มี ' + b.questions.length + ' ข้อ กดคำตอบครั้งเดียวก็ส่งแล้ว')}${p('โหวตได้ถึง <b>' + esc(when(b.closesAt)) + '</b>')}<a href="${esc(url)}" style="display:block;background:${a};color:#fff;text-align:center;text-decoration:none;border-radius:12px;padding:15px;${F}font-size:17px;font-weight:700">เปิดใบโหวตของฉัน</a>${p('ลิงก์นี้เป็นของคุณคนเดียว อย่าส่งต่อ', 'margin:16px 0 0;font-size:14px;color:#4d5b54')}</div></div></div>` };
}
async function main() {
  const env = loadEnv(); const id = process.argv[2]; const b = loadAll(env.BALLOT_DIR).get(id);
  if (!b) throw new Error('Ballot not found: ' + id);
  if (!/^https:\/\/[^/]+$/.test(env.PUBLIC_URL || '')) throw new Error('PUBLIC_URL in .env must look like https://name.ts.net');
  const really = process.argv.includes('--send'); const mail = gmail(env); const dir = path.join(env.DATA_DIR, 'preview');
  if (really && b.voters.some((v) => !/^[^@\s,]+@[^@\s,]+$/.test(v.email || ''))) throw new Error('Every voter needs one email address');
  if (!really) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  for (const v of b.voters) {
    const m = invite(b, v, `${env.PUBLIC_URL}/v/${b.id}/${v.id}/${sign(env.VOTE_SECRET, b.id, v.id)}`);
    if (really) { await mail.send(m); console.log('Sent to ' + v.name); } else { fs.writeFileSync(path.join(dir, b.id + '-' + v.id + '.html'), '<meta charset="utf-8">' + m.html, { mode: 0o600 }); console.log('Preview saved for ' + v.name); }
  }
  if (!really) console.log('Nothing was sent. Add --send to email the links.');
}
module.exports = { invite };
if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(1); });
