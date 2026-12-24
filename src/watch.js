'use strict';
// Vote Watch: the small always-on part for the PC. Looks for vote emails and tells you at once.
// Started by windows\start.ps1, which takes the Google key from Windows Credential Manager.
const fs = require('node:fs');
const path = require('node:path');
const { loadVotes } = require('./lib/votes');
const { openJournal } = require('./lib/journal');
const { createGmail } = require('./lib/gmail');
const { createAi } = require('./lib/ai');
const { createWatcher } = require('./lib/watcher');
const { createConsole } = require('./lib/console');
const { createLog } = require('./lib/log');
const DEFAULTS = { checkSeconds: 20, checkSecondsWhenDone: 600, port: 1881, ai: true, aiModel: 'auto' };

// Settings live in rules.json. A wrong value falls back to the normal one.
function loadRules(file) {
  let r = {}; try { r = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch { /* use the normal settings */ }
  const whole = (x, min, max, normal) => (Number.isInteger(x) && x >= min && x <= max ? x : normal);
  return { checkSeconds: whole(r.checkSeconds, 10, 3600, DEFAULTS.checkSeconds), checkSecondsWhenDone: whole(r.checkSecondsWhenDone, 60, 86400, DEFAULTS.checkSecondsWhenDone), port: whole(r.port, 1024, 65535, DEFAULTS.port),
    ai: r.ai !== false, aiModel: typeof r.aiModel === 'string' && r.aiModel ? r.aiModel : DEFAULTS.aiModel };
}
// The key is handed over once, in this process only, and then removed from its environment.
function takeKeys(env) {
  const text = env.VOTE_WATCH_KEYS; delete env.VOTE_WATCH_KEYS;
  try { const k = JSON.parse(text); return k.client_id && k.client_secret && k.refresh_token && k.address ? k : null; } catch { return null; }
}
// Often while votes are missing, rarely when all are in, slower after each error in a row.
function nextWait(rules, { done, errors }) {
  if (errors) return Math.min(rules.checkSeconds * 2 ** Math.min(errors, 6), 600) * 1000;
  return (done ? rules.checkSecondsWhenDone : rules.checkSeconds) * 1000;
}
async function main({ root = path.join(__dirname, '..'), env = process.env, fetchFn = fetch, exit = process.exit } = {}) {
  const { version } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  const rules = loadRules(path.join(root, 'rules.json')); const keys = takeKeys(env); const log = createLog(path.join(root, 'logs', 'app'));
  const journal = openJournal(path.join(root, 'data'), 'watch'); if (journal.half) log('half.line.set.aside');
  const watcher = createWatcher({ load: () => loadVotes(path.join(root, 'votes')), gmail: keys && createGmail(keys, { fetchFn }), journal, ai: rules.ai ? createAi({ model: rules.aiModel, fetchFn }) : null, log });
  let timer = null; let errors = 0; let closing = false;
  function plan() { clearTimeout(timer); if (!closing) timer = setTimeout(tick, nextWait(rules, { done: watcher.allDone(), errors })); }
  async function tick() { const r = await watcher.check(); errors = r.ok && !watcher.status.alertProblem ? 0 : errors + 1; plan(); }
  function stop() { if (closing) return; closing = true; clearTimeout(timer); app.server.close(); app.server.closeAllConnections(); setTimeout(() => exit(0), 100); }
  const app = createConsole({ watcher, version, port: rules.port, address: keys ? keys.address : '', log, stop, onCheck: () => { errors = 0; plan(); } });
  await new Promise((ok, no) => { app.server.once('error', no); app.server.listen(rules.port, '127.0.0.1', ok); });
  log('start', { version, connected: Boolean(keys), votes: watcher.results().votes.length });
  console.log('Vote Watch ' + version + ' is running: http://127.0.0.1:' + rules.port);
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, stop);
  tick();
  return { watcher, app, stop };
}
if (require.main === module) main().catch((e) => { console.error(e.code === 'EADDRINUSE' ? 'Vote Watch is already running.' : e.message); process.exit(1); });
module.exports = { main, loadRules, takeKeys, nextWait };
