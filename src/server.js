'use strict';
const { loadEnv } = require('./env');
const { loadAll } = require('./lib/ballot');
const { gmail } = require('./lib/mail');
const store = require('./lib/store');
const token = require('./lib/token');
const { createApp } = require('./app');
const env = loadEnv();
token.sign(env.VOTE_SECRET, 'x', 'x'); // stop now if the secret is missing
const log = (event, more) => console.log(JSON.stringify({ at: new Date().toISOString(), event, ...more })); // never links, names or emails
const ballots = loadAll(env.BALLOT_DIR);
const mail = gmail(env);
const app = createApp({ ballots, store: store.open(env.DATA_DIR), mail, secret: env.VOTE_SECRET, inbox: env.VOTE_INBOX, log });
const port = Number(env.PORT || 8787);
app.server.listen(port, '127.0.0.1', () => { log('start', { port, ballots: ballots.size, mail: mail.ready && Boolean(env.VOTE_INBOX) }); app.flushMail(); });
setInterval(() => app.flushMail(), 60000).unref();
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => app.server.close(() => process.exit(0)));
