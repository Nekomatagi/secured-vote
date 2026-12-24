'use strict';
// Gmail for Vote Watch: search, open and send. Nothing here can delete, move or label an email.
// Two permissions: gmail.readonly and gmail.send. The key comes from Windows Credential Manager (see windows\keys.ps1).
const { buildRaw } = require('./mail');
const { address } = require('./sorter');
const SCOPES = ['https://www.googleapis.com/auth/gmail.readonly', 'https://www.googleapis.com/auth/gmail.send'];
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const API = 'https://gmail.googleapis.com/gmail/v1/users/me/';

// code: offline | busy | signin | scope | api-off | other
class GmailError extends Error { constructor(code, message, link = '') { super(message); this.code = code; this.link = link; } }

async function explain(res) {
  const body = await res.text().catch(() => ''); let j = {}; try { j = JSON.parse(body); } catch { /* not JSON */ }
  const e = (j && j.error) || {}; const reasons = [...(e.errors || []).map((x) => x.reason), ...(e.details || []).map((x) => x.reason), e.status].join(' ');
  if (res.status === 401) return new GmailError('signin', 'Google no longer accepts the sign-in');
  if (/accessNotConfigured|SERVICE_DISABLED/i.test(reasons)) {
    const link = /https:\/\/console\.(?:developers|cloud)\.google\.com\/[^\s"\\]+/.exec(body);
    return new GmailError('api-off', 'The Gmail API is off for this key', link ? link[0] : 'https://console.cloud.google.com/apis/library/gmail.googleapis.com');
  }
  if (/insufficientPermissions|ACCESS_TOKEN_SCOPE_INSUFFICIENT/i.test(reasons)) return new GmailError('scope', 'A Gmail permission is missing');
  if (res.status === 429 || res.status >= 500 || /rateLimit|RESOURCE_EXHAUSTED/i.test(reasons)) return new GmailError('busy', 'Gmail is busy: HTTP ' + res.status);
  return new GmailError('other', 'Gmail answered HTTP ' + res.status);
}

// ---------- the text of an email ----------

function decode(data, type) {
  const bytes = Buffer.from(String(data || ''), 'base64url');
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { /* an old Thai mail app */ }
  const c = /charset="?([\w-]+)/i.exec(type || '');
  try { return new TextDecoder(c ? c[1] : 'windows-874').decode(bytes); } catch { return new TextDecoder('windows-874').decode(bytes); }
}
function htmlToText(html) {
  const cut = html.search(/<(div|blockquote)[^>]*(gmail_quote|type="?cite)/i);
  const map = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', apos: "'" };
  return (cut >= 0 ? html.slice(0, cut) : html)
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, '').replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (all, d, h, n) => { const code = d ? Number(d) : h ? parseInt(h, 16) : 0; return code ? (code <= 0x10ffff ? String.fromCodePoint(code) : '') : map[String(n).toLowerCase()] || all; })
    .replace(/\n{3,}/g, '\n\n').trim();
}
function textOf(payload) {
  const found = { plain: '', html: '' };
  (function walk(p) {
    if (!p || p.filename) return; // attachments are never read
    const type = ((p.headers || []).find((h) => /^content-type$/i.test(h.name)) || {}).value;
    if (p.body && p.body.data) {
      if (p.mimeType === 'text/plain') found.plain += decode(p.body.data, type) + '\n';
      else if (p.mimeType === 'text/html') found.html += decode(p.body.data, type);
    }
    (p.parts || []).forEach(walk);
  })(payload);
  return (found.plain.trim() || htmlToText(found.html)).trim();
}
function toMessage(j) {
  const all = (name) => ((j.payload && j.payload.headers) || []).filter((h) => h.name.toLowerCase() === name).map((h) => h.value);
  return { id: j.id, threadId: j.threadId, labels: j.labelIds || [], at: Number(j.internalDate) || 0, from: address(all('from')[0]), subject: all('subject')[0] || '', auth: all('authentication-results'), text: textOf(j.payload) };
}

// ---------- the client ----------

function createGmail(keys, { fetchFn = fetch, now = Date.now } = {}) {
  let access = ''; let until = 0;
  async function request(url, init) {
    try { return await fetchFn(url, { ...init, signal: AbortSignal.timeout(20000) }); } catch { throw new GmailError('offline', 'Google cannot be reached'); }
  }
  async function token() {
    if (access && now() < until) return access;
    const res = await request(TOKEN_URL, { method: 'POST', body: new URLSearchParams({ client_id: keys.client_id, client_secret: keys.client_secret, refresh_token: keys.refresh_token, grant_type: 'refresh_token' }) });
    if (!res.ok) throw res.status === 429 || res.status >= 500 ? new GmailError('busy', 'Google is busy: HTTP ' + res.status) : new GmailError('signin', 'Google no longer accepts the sign-in');
    const j = await res.json(); access = j.access_token; until = now() + ((j.expires_in || 3600) - 120) * 1000;
    return access;
  }
  async function call(path, init = {}, again = true) {
    const res = await request(API + path, { ...init, headers: { ...init.headers, Authorization: 'Bearer ' + (await token()) } });
    if (res.status === 401 && again) { access = ''; return call(path, init, false); } // an old token: get a new one, once
    if (!res.ok) throw await explain(res);
    return res.json();
  }
  return {
    address: keys.address,
    profile: async () => (await call('profile')).emailAddress,
    // Newest first. Spam is searched too, so a vote cannot get lost there.
    async search(q) {
      const ids = []; let page = '';
      do {
        const j = await call('messages?' + new URLSearchParams({ q, includeSpamTrash: 'true', maxResults: '100', ...(page && { pageToken: page }) }));
        ids.push(...(j.messages || []).map((m) => m.id)); page = j.nextPageToken;
      } while (page && ids.length < 500);
      return ids;
    },
    headers: async (id) => toMessage(await call('messages/' + encodeURIComponent(id) + '?format=metadata&metadataHeaders=From&metadataHeaders=Subject')),
    open: async (id) => toMessage(await call('messages/' + encodeURIComponent(id) + '?format=full')),
    send: (msg) => call('messages/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ raw: Buffer.from(buildRaw({ from: keys.address, ...msg })).toString('base64url') }) }),
  };
}
module.exports = { createGmail, GmailError, SCOPES, TOKEN_URL, textOf, htmlToText };
