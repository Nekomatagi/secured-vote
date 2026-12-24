'use strict';
// One JSON line per event, one file per day, kept 90 days. No keys, and emails are masked (s***@gmail.com).
const fs = require('node:fs');
const path = require('node:path');
const mask = (s) => String(s).replace(/([A-Za-z0-9])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g, '$1***@$2');

function createLog(dir, { keepDays = 90, now = Date.now } = {}) {
  fs.mkdirSync(dir, { recursive: true }); let cleaned = '';
  const day = (t) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
  return function log(event, more = {}) {
    const today = day(now());
    try {
      if (cleaned !== today) {
        cleaned = today; const oldest = day(now() - keepDays * 86400000);
        for (const f of fs.readdirSync(dir)) if (/^\d{4}-\d\d-\d\d\.jsonl$/.test(f) && f.slice(0, 10) < oldest) fs.unlinkSync(path.join(dir, f));
      }
      fs.appendFileSync(path.join(dir, today + '.jsonl'), mask(JSON.stringify({ at: new Date(now()).toISOString(), event, ...more })) + '\n');
    } catch { /* a log problem must never stop the app */ }
  };
}
module.exports = { createLog, mask };
