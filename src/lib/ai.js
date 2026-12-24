'use strict';
// Local AI (Ollama on this PC) reads a reply that was written in words: one short English line, and which
// answer it sounds like. It is asked once per reply. It never counts a vote, and the text never leaves the PC.
const FOREIGN = /[\u0E00-\u0E7F\u3040-\u30FF\u3400-\u9FFF]/;

function prompt(vote, words) {
  const [a, b] = vote.options;
  return [
    'A business partner in Thailand was asked: "' + vote.title.en + '"',
    'The answers are: ' + vote.options.map((o) => o.id + ' = ' + o.en + ' (' + o.th + ')').join('; ') + '.',
    'Instead of pressing a button he wrote a reply. Read it and give JSON with two fields:',
    'sounds_like: the answer his words are closest to (' + vote.options.map((o) => o.id).join(', ') + '), or "unclear".',
    'english: his words in one short, plain English sentence. Do not add anything he did not write.',
    '',
    'Example reply: ขอคิดดูก่อนนะ อาทิตย์หน้าค่อยตอบ',
    'Example JSON: {"sounds_like":"unclear","english":"He wants to think about it and will answer next week."}',
    '',
    'Reply: ' + String(words).slice(0, 1000),
    'JSON:',
  ].join('\n');
}
// The answer is used only if it has the right shape and is really in English.
function clean(vote, raw) {
  let j; try { j = JSON.parse(/\{[\s\S]*\}/.exec(String(raw || '').replace(/<think>[\s\S]*?<\/think>/g, ''))[0]); } catch { return null; }
  const sounds = [...vote.options.map((o) => o.id), 'unclear'].includes(j.sounds_like) ? j.sounds_like : 'unclear';
  const en = String(j.english || '').replace(/\s+/g, ' ').trim();
  if (!en || en.length > 240 || FOREIGN.test(en)) return sounds === 'unclear' ? null : { sounds, en: '' };
  return { sounds, en };
}
// "auto": the biggest installed text model up to 6 GB. A small one is always there, because Buyee Watch uses it.
function choose(models) {
  const fits = models.filter((m) => !/embed|bge|minilm|vision|llava|coder|cloud/i.test(m.name) && m.size > 0 && m.size <= 6e9).sort((a, b) => b.size - a.size);
  return fits.length ? fits[0].name : '';
}
function createAi({ url = 'http://127.0.0.1:11434', model = 'auto', fetchFn = fetch, waitMs = 60000 } = {}) {
  async function name() {
    if (model !== 'auto') return model;
    const r = await fetchFn(url + '/api/tags', { signal: AbortSignal.timeout(5000) });
    return choose((await r.json()).models || []);
  }
  // Never throws and never holds an alert longer than waitMs: without AI the alert just has no AI line.
  async function read(vote, words) {
    try {
      const m = await name(); if (!m) return null;
      const r = await fetchFn(url + '/api/generate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(waitMs),
        body: JSON.stringify({ model: m, prompt: prompt(vote, words), stream: false, keep_alive: 0, options: { temperature: 0, num_predict: 200 },
          format: { type: 'object', properties: { sounds_like: { type: 'string', enum: [...vote.options.map((o) => o.id), 'unclear'] }, english: { type: 'string' } }, required: ['sounds_like', 'english'] } }),
      });
      if (!r.ok) return null;
      const out = clean(vote, (await r.json()).response);
      return out && { ...out, model: m };
    } catch { return null; }
  }
  return { read };
}
module.exports = { createAi, choose, clean, prompt };
