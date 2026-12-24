'use strict';
// A pretend Google and a pretend Ollama for the tests. Nothing here touches the internet.
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64url');
const PASS = (from) => 'mx.google.com; dkim=pass header.i=@' + from.split('@')[1] + ' header.s=20230601 header.b=abc; spf=pass (google.com: domain of ' + from + ' designates 209.85.220.41 as permitted sender) smtp.mailfrom=' + from + '; dmarc=pass (p=NONE sp=QUARANTINE dis=NONE) header.from=' + from.split('@')[1];

function fakeGoogle({ owner = 'owner@example.com', scopes = null } = {}) {
  const g = { owner, mails: [], sent: [], calls: [], down: '', sendDown: '', ollama: null, token: 0, models: [{ name: 'qwen2.5:1.5b', size: 986e6 }] };
  let n = 0;
  g.mail = ({ from, name = 'Someone', subject, text = '', html = '', labels = ['INBOX', 'UNREAD'], auth, at = '2026-12-25T02:12:00Z', id }) => {
    const a = auth === undefined ? [PASS(from)] : auth;
    const m = { id: id || 'm' + ++n, threadId: 't' + n, labelIds: labels, internalDate: String(Date.parse(at)),
      payload: { mimeType: 'multipart/alternative', headers: [...a.map((value) => ({ name: 'Authentication-Results', value })), { name: 'From', value: name + ' <' + from + '>' }, { name: 'Subject', value: subject }],
        parts: [...(text ? [{ mimeType: 'text/plain', headers: [{ name: 'Content-Type', value: 'text/plain; charset="UTF-8"' }], body: { data: b64(text) } }] : []), ...(html ? [{ mimeType: 'text/html', body: { data: b64(html) } }] : [])] } };
    g.mails.unshift(m); return m;
  };
  const ok = (j) => new Response(JSON.stringify(j), { status: 200 });
  const fail = (status, error) => new Response(JSON.stringify({ error }), { status });
  g.fetch = async (url, init = {}) => {
    const u = new URL(url); const path = u.pathname.replace('/gmail/v1/users/me/', '');
    if (u.port === '11434') {
      if (!g.ollama) throw new TypeError('fetch failed');
      if (u.pathname === '/api/tags') return ok({ models: g.models });
      const body = JSON.parse(init.body); g.calls.push('ollama ' + body.model); return ok({ response: await g.ollama(body) });
    }
    if (g.down === 'offline') throw new TypeError('fetch failed');
    if (u.hostname === 'oauth2.googleapis.com') {
      const b = new URLSearchParams(init.body); g.calls.push('token ' + b.get('grant_type'));
      if (g.down === 'signin') return fail(400, 'invalid_grant');
      return ok({ access_token: 'T' + ++g.token, expires_in: 3599, scope: scopes || 'https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.send', ...(b.get('grant_type') === 'authorization_code' ? { refresh_token: 'refresh-1' } : {}) });
    }
    if (g.expired && String(init.headers.Authorization).endsWith(g.expired)) return fail(401, { code: 401, status: 'UNAUTHENTICATED' });
    if (g.down === 'busy') return fail(429, { code: 429, errors: [{ reason: 'rateLimitExceeded' }] });
    if (g.down === 'api-off') return fail(403, { code: 403, status: 'PERMISSION_DENIED', message: 'Gmail API has not been used in project 123 before or it is disabled. Enable it by visiting https://console.developers.google.com/apis/api/gmail.googleapis.com/overview?project=123 then retry.', errors: [{ reason: 'accessNotConfigured' }] });
    if (path === 'profile') return ok({ emailAddress: g.owner });
    if (path === 'messages/send') {
      if (g.sendDown) return fail(g.sendDown, { code: g.sendDown, errors: [{ reason: 'backendError' }] });
      const raw = Buffer.from(JSON.parse(init.body).raw, 'base64url').toString('utf8'); g.calls.push('send');
      const subject = /Subject: ([\s\S]*?)\r\nMIME/.exec(raw)[1].split('\r\n ').map((w) => Buffer.from(/\?B\?(.*)\?=/.exec(w)[1], 'base64').toString()).join('');
      const parts = raw.split(/\r\n--sv_[0-9a-f]+(?:--)?\r\n/).slice(1).map((p) => Buffer.from(p.split('\r\n\r\n').slice(1).join('').replace(/\s/g, ''), 'base64').toString('utf8'));
      g.sent.push({ to: /^To: (.*)$/m.exec(raw)[1].trim(), subject, text: parts[0], html: parts[1] }); return ok({ id: 's' + g.sent.length });
    }
    if (path === 'messages') {
      const q = u.searchParams.get('q'); g.calls.push('search ' + q); const word = /subject:(\S+)/.exec(q)[1].toLowerCase(); const after = Number(/after:(\d+)/.exec(q)[1]) * 1000;
      const hits = g.mails.filter((m) => m.payload.headers.find((h) => h.name === 'Subject').value.toLowerCase().includes(word) && Number(m.internalDate) >= after);
      return ok(hits.length ? { messages: hits.map(({ id, threadId }) => ({ id, threadId })) } : { resultSizeEstimate: 0 });
    }
    const m = g.mails.find((x) => 'messages/' + x.id === path); if (!m) return fail(404, { code: 404 });
    const meta = u.searchParams.get('format') === 'metadata'; g.calls.push((meta ? 'headers ' : 'open ') + m.id);
    return ok(meta ? { ...m, payload: { headers: m.payload.headers.filter((h) => u.searchParams.getAll('metadataHeaders').includes(h.name)) } } : m);
  };
  return g;
}
module.exports = { fakeGoogle, PASS };
