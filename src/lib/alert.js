'use strict';
// The emails you get. Thai first, then English. Made for a phone: the news is in the subject.
// No colored boxes behind text, because some mail apps remove them.
const { esc } = require('./page');
const GREEN = '#2f6b4f'; const INK = '#1d2a24'; const GRAY = '#5c6b63'; const AMBER = '#a05a00';
const FONT = "font-family:-apple-system,'Sarabun','Noto Sans Thai','Leelawadee UI',Thonburi,Tahoma,sans-serif;";
const fmt = (lang, t, o) => new Intl.DateTimeFormat(lang, { timeZone: 'Asia/Bangkok', ...o }).format(new Date(t));
const clock = (t) => fmt('en-GB', t, { hour: '2-digit', minute: '2-digit' });
const dayTh = (t) => fmt('th-TH', t, { weekday: 'short', day: 'numeric', month: 'short' });
const label = (o, lang) => o.letter + ': ' + o[lang];

function layout({ at, title, big, bigColor = GREEN, lines = [], list = [], after = [], english = [] }) {
  const p = (t, s = '') => `<p style="margin:0 0 10px;${FONT}font-size:16px;line-height:1.6;color:${INK};${s}">${esc(t)}</p>`;
  const html = `<div style="max-width:480px;margin:0 auto;padding:8px 4px 24px">
<p style="margin:0 0 18px;${FONT}font-size:13px;color:${GRAY}"><span style="color:${GREEN}">●</span> Vote Watch · ${esc(dayTh(at))} · ${esc(clock(at))}</p>
<p style="margin:0 0 4px;${FONT}font-size:22px;line-height:1.4;font-weight:700;color:${INK}">${esc(title)}</p>
${big ? `<p style="margin:0 0 14px;${FONT}font-size:32px;line-height:1.3;font-weight:700;color:${bigColor}">${esc(big)}</p>` : ''}
${lines.map((l) => p(l)).join('\n')}
${list.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:14px 0;border-collapse:collapse">${list.map(([who, what, on]) => `<tr><td style="padding:10px 0;border-top:1px solid #dfe7e2;${FONT}font-size:16px;color:${INK}">${esc(who)}</td><td align="right" style="padding:10px 0;border-top:1px solid #dfe7e2;${FONT}font-size:16px;font-weight:${on ? 700 : 400};color:${on ? GREEN : GRAY}">${esc(what)}</td></tr>`).join('')}</table>` : ''}
${after.map((l) => p(l)).join('\n')}
<div lang="en" style="margin-top:18px;padding-top:14px;border-top:1px solid #dfe7e2">${english.map((l) => p(l, 'font-size:14px;color:' + GRAY)).join('\n')}</div>
</div>`;
  const text = [title, big, ...lines, ...list.map(([w, x]) => w + ': ' + x), ...after, '', ...english].filter((l) => l !== undefined && l !== null && l !== '').join('\n');
  return { html, text };
}
function count(t, lang) {
  const used = t.counts.filter((c) => c.count);
  if (used.length === 1 && t.of > 1) return lang === 'th' ? used[0].option.th + 'ทุกคน' : 'everyone chose ' + label(used[0].option, 'en');
  return used.map((c) => c.option[lang] + ' ' + c.count).join(' · ');
}
const quote = (w) => '“' + String(w).slice(0, 500) + '”';

// vote: the vote file · row: what happened · t: the count after it · before: this voter's earlier answer · ai: the AI line
function build(vote, row, t, { before = null, ai = null } = {}) {
  const voter = vote.voters.find((v) => v.id === row.voter); const option = vote.options.find((o) => o.id === row.choice);
  const list = t.voters.map((v) => [v.voter.th, v.option ? '✓ ' + label(v.option, 'th') : 'รออยู่', Boolean(v.option)]);
  const left = t.voters.filter((v) => !v.option); const n = t.voted + '/' + t.of;
  const guess = ai && vote.options.find((o) => o.id === ai.sounds);
  const aiTh = ai ? ['AI อ่านแล้ว' + (guess ? 'น่าจะหมายถึง ' + label(guess, 'th') : 'ยังไม่ชัดเจน')] : [];
  const aiEn = ai ? ['The AI on your PC thinks this means ' + (guess ? label(guess, 'en') : 'nothing clear yet') + (ai.en ? '. "' + ai.en + '"' : '')] : [];
  const at = row.at;

  if (row.kind === 'vote') {
    const changed = before && before !== row.choice;
    const leftTh = t.done ? 'ครบทุกคนแล้ว: ' + count(t, 'th') : 'ยังรอ ' + left.map((v) => v.voter.th).join(', ');
    const leftEn = t.done ? 'Everyone has voted: ' + count(t, 'en') + '.' : 'Still waiting for ' + left.map((v) => v.voter.en).join(', ') + '.';
    return {
      subject: t.done ? '🎉 โหวตครบแล้ว: ' + count(t, 'th') + ' (' + n + ')' : (changed ? '🔁 ' + voter.th + 'เปลี่ยนเป็น ' : '✅ ' + voter.th + 'โหวต ') + label(option, 'th') + ' (' + n + ')',
      ...layout({ at, title: voter.th + (changed ? 'เปลี่ยนคำตอบ' : 'โหวตแล้ว'), big: label(option, 'th'), lines: [vote.title.th, ...(row.words ? [voter.th + 'เขียนว่า ' + quote(row.words), ...aiTh] : [])], list, after: [leftTh],
        english: [voter.en + (changed ? ' changed the vote to ' : ' voted ') + label(option, 'en') + '. ' + t.voted + ' of ' + t.of + ' have voted. ' + leftEn, ...aiEn] }),
    };
  }
  if (row.kind === 'words') {
    const letters = vote.options.map((o) => o.letter).join(' หรือ '); const lettersEn = vote.options.map((o) => o.letter).join(' or ');
    return { subject: '💬 ' + voter.th + 'ตอบเป็นข้อความ ยังไม่นับเป็นโหวต',
      ...layout({ at, title: voter.th + 'ตอบมาแล้ว', lines: [row.words ? quote(row.words) : 'ไม่มีข้อความ อาจเป็นรูป เปิดดูในอีเมลได้เลย', ...aiTh], list, after: ['ยังไม่นับเป็นโหวต ให้กดปุ่มในอีเมล หรือตอบกลับแค่ ' + letters + ' ก็พอ'],
        english: [voter.en + ' replied in words, so it is not counted as a vote yet. He can press the button, or reply with just ' + lettersEn + '.', ...aiEn] }) };
  }
  if (row.kind === 'unsure') {
    const says = option ? label(option, 'th') : row.words ? quote(row.words) : 'ไม่ชัดเจน';
    const why = {
      address: ['มีโหวตจากอีเมลที่ไม่อยู่ในรายชื่อ', 'เปิดหน้า Vote Watch บนคอมของคุณ แล้วกดว่าเป็นของใคร', 'This came from an address that is not on the list, so it is not counted. Open Vote Watch on your PC and press whose vote it is.'],
      sender: ['มีโหวตที่ Google ยืนยันผู้ส่งไม่ได้', 'ถามเจ้าตัวก่อน แล้วกดยืนยันที่หน้า Vote Watch บนคอมของคุณ', 'Google could not confirm who sent this, so it is not counted. Ask the person first, then confirm it in Vote Watch on your PC.'],
      mixed: ['โหวตนี้ไม่ชัดเจน', 'หัวข้อกับข้อความในอีเมลบอกคนละคำตอบ ขอให้เจ้าตัวกดใหม่อีกครั้ง', 'The subject and the text of this email say two different answers, so it is not counted. Ask the person to press again.'],
    }[row.reason];
    return { subject: '⚠️ ' + why[0], ...layout({ at, title: why[0], big: option ? says : '', bigColor: AMBER, lines: ['จาก ' + row.from, ...(option ? [] : [says])], list, after: [why[1]], english: ['From ' + row.from + '. ' + why[2]] }) };
  }
  if (row.kind === 'test') return { subject: '🧪 ทดสอบผ่าน ปุ่ม ' + option.letter + ' ใช้ได้',
    ...layout({ at, title: 'ทดสอบผ่าน', big: label(option, 'th'), lines: ['นี่คือโหวตของคุณเอง ระบบไม่นับ'], list, english: ['The test worked. This was your own vote, so it is not counted.'] }) };
  return null;
}
const testAlert = (at) => ({ subject: '🔔 Vote Watch แจ้งเตือนได้แล้ว', ...layout({ at, title: 'แจ้งเตือนได้แล้ว', lines: ['ถ้ามีคนโหวต คุณจะได้อีเมลแบบนี้ภายในหนึ่งนาที'], english: ['Alerts work. When someone votes, you get an email like this within a minute.'] }) });
module.exports = { build, testAlert, label, clock };
