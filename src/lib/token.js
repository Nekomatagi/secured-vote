'use strict';
// A link is signed for one voter on one ballot. Changing any part of it breaks the signature.
const crypto = require('node:crypto');

function sign(secret, ballotId, voterId) {
  if (!secret || secret.length < 32) throw new Error('VOTE_SECRET is missing or shorter than 32 characters');
  return crypto.createHmac('sha256', secret).update(JSON.stringify([ballotId, voterId])).digest('base64url');
}
function check(secret, ballotId, voterId, token) {
  const want = Buffer.from(sign(secret, ballotId, voterId));
  const got = Buffer.from(String(token || ''));
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}
module.exports = { sign, check };
