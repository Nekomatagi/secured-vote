'use strict';
const fs = require('node:fs');
const path = require('node:path');
// Reads .env next to package.json. Real environment variables win.
function loadEnv(root = path.join(__dirname, '..')) {
  const file = process.env.ENV_FILE || path.join(root, '.env'); const env = {};
  if (fs.existsSync(file)) for (const l of fs.readFileSync(file, 'utf8').split(/\r?\n/)) { const m = /^([A-Z_]+)=(.*)$/.exec(l.trim()); if (m) env[m[1]] = m[2].trim(); }
  const out = { ...env, ...process.env };
  out.DATA_DIR = path.resolve(root, out.DATA_DIR || './data'); out.BALLOT_DIR = path.resolve(root, out.BALLOT_DIR || './ballots');
  return out;
}
module.exports = { loadEnv };
