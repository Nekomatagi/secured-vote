'use strict';
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const when = (iso) => new Intl.DateTimeFormat('th-TH', { timeZone: 'Asia/Bangkok', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)) + ' น.';
const CSS = (a) => `*{box-sizing:border-box}body{margin:0;background:#f3f6f4;color:#1d2a24;font:17px/1.65 -apple-system,'Sarabun','Noto Sans Thai','Leelawadee UI',Thonburi,Tahoma,sans-serif}
main{max-width:560px;margin:0 auto;background:#fff;min-height:100vh}header{background:${a};color:#fff;padding:26px 22px}header p{margin:0;opacity:.88;font-size:15px}h1{margin:0;font-size:25px;line-height:1.4}
.in{padding:20px 22px 36px}.note{background:#f3f6f4;border-radius:12px;padding:12px 14px;margin:14px 0 4px}section{border-top:1px solid #dfe7e2;padding:18px 0 6px}section:first-of-type{border:0}h2{font-size:18px;margin:0 0 10px;line-height:1.5}
.opts{display:grid;gap:10px}button{font:inherit;font-weight:700;min-height:54px;padding:10px 14px;border-radius:12px;border:2px solid #b9d3c5;background:#fff;color:#1d2a24;cursor:pointer;touch-action:manipulation}
button:active{transform:scale(.98)}button:focus-visible{outline:3px solid #1d2a24;outline-offset:2px}button[aria-pressed=true]{background:${a};border-color:${a};color:#fff}button.busy{animation:blink .6s infinite alternate}button:disabled{cursor:default}@keyframes blink{to{opacity:.35}}
.say{min-height:28px;margin:8px 0 0;font-size:15px;color:#4d5b54}.say.bad{color:#a32020;font-weight:700}footer{font-size:14px;color:#4d5b54;border-top:1px solid #dfe7e2;padding-top:14px;margin-top:14px}a{color:${a}}`;
const shell = (title, accent, body, script = '') => `<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title><style>${CSS(accent)}</style></head><body><main>${body}</main>${script}</body></html>`;

// Plain script. A press blinks at once and turns solid only after the server has saved the vote.
const JS = `(function(){var closed=document.body.querySelector('main').dataset.closed==='1';
document.querySelectorAll('section').forEach(function(s){var say=s.querySelector('.say'),btns=[].slice.call(s.querySelectorAll('button')),busy=false;
btns.forEach(function(b){b.addEventListener('click',function(){if(busy||closed)return;busy=true;b.classList.add('busy');btns.forEach(function(x){x.disabled=true});say.className='say';say.textContent='กำลังส่ง…';
var stop=new AbortController(),t=setTimeout(function(){stop.abort()},15000);
fetch(location.pathname,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question:s.dataset.q,choice:b.dataset.c}),signal:stop.signal})
.then(function(r){return r.json().then(function(j){if(!r.ok||!j.ok)throw new Error(j.message||'');return j})})
.then(function(j){btns.forEach(function(x){x.setAttribute('aria-pressed',String(x===b))});say.textContent='✓ บันทึกแล้ว '+j.time+' น.'})
.catch(function(e){say.className='say bad';say.textContent=(e&&e.name!=='AbortError'&&e.message&&/[\\u0E00-\\u0E7F]/.test(e.message))?e.message:'ยังไม่ได้บันทึก กรุณากดอีกครั้ง'})
.then(function(){clearTimeout(t);busy=false;b.classList.remove('busy');btns.forEach(function(x){x.disabled=closed})})})})})})();`;

function votePage(ballot, voter, chosen, closed, nonce) {
  const a = ballot.accent || '#2f6b4f';
  const qs = ballot.questions.map((q, i) => `<section data-q="${esc(q.id)}"><h2>${i + 1}. ${esc(q.text)}</h2><div class="opts">${q.options.map((o) => `<button type="button" data-c="${esc(o.id)}" aria-pressed="${chosen[q.id] === o.id}"${closed ? ' disabled' : ''}>${esc(o.text)}</button>`).join('')}</div><p class="say" role="status">${chosen[q.id] ? '✓ บันทึกแล้ว' : ''}</p></section>`).join('');
  const body = `<header><p>${esc(ballot.org)}</p><h1>${esc(ballot.title)}</h1></header><div class="in"><p>สวัสดี ${esc(voter.name)}</p><div class="note">${closed ? '<b>ปิดโหวตแล้ว</b> เมื่อ' : 'โหวตได้ถึง '}${esc(when(ballot.closesAt))}</div>${closed ? '' : '<p>กดคำตอบได้เลย กดครั้งเดียวก็ส่งแล้ว เปลี่ยนคำตอบได้จนกว่าจะปิดโหวต</p>'}${qs}<footer>ลิงก์นี้เป็นของคุณคนเดียว อย่าส่งต่อ ใครมีลิงก์นี้จะโหวตแทนคุณได้<br><a href="/v/privacy/${esc(ballot.id)}">ความเป็นส่วนตัว / Privacy</a></footer></div>`;
  return shell(ballot.title, a, body, `<script nonce="${nonce}">${JS}</script>`).replace('<main>', `<main data-closed="${closed ? 1 : 0}">`);
}
function privacyPage(ballot) {
  const c = esc(ballot.contact || '');
  return shell('ความเป็นส่วนตัว', ballot.accent || '#2f6b4f', `<header><h1>ความเป็นส่วนตัว</h1><p>Privacy</p></header><div class="in">
<section><h2>เราเก็บอะไร</h2>ชื่อและอีเมลของคุณ คำตอบที่กด และเวลาที่กด ไม่เก็บเลขบัตรประชาชน ไม่ใช้คุกกี้</section>
<section><h2>เอาไปทำอะไร</h2>นับคะแนนโหวตนี้เท่านั้น ไม่ขาย ไม่ใช้โฆษณา</section>
<section><h2>ใครเห็น</h2>เจ้าของโหวต คำตอบเก็บไว้ในเครื่องของเจ้าของโหวต และส่งเข้าอีเมลของเขา</section>
<section><h2>ขอดูหรือขอลบ</h2>ติดต่อ ${c}</section>
<section lang="en"><h2>In English</h2>We keep your name and email, the answers you press and the time. We use them only to count this vote. The vote owner sees them, on their own server and in their email. No ID card number, no cookies, no ads. To see or delete your data, contact ${c}.</section></div>`);
}
const messagePage = (title, text) => shell(title, '#4d5b54', `<header><h1>${esc(title)}</h1></header><div class="in"><p>${esc(text)}</p></div>`);
module.exports = { votePage, privacyPage, messagePage, esc, when };
