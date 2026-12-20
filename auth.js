'use strict';
// Google və Apple ilə giriş: id_token serverdə yoxlanılır (xarici paket yoxdur).
const crypto = require('crypto');
const SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const PROVIDERS = {
  google: { jwks: 'https://www.googleapis.com/oauth2/v3/certs', iss: ['https://accounts.google.com', 'accounts.google.com'], aud: () => process.env.GOOGLE_CLIENT_ID },
  apple: { jwks: 'https://appleid.apple.com/auth/keys', iss: ['https://appleid.apple.com'], aud: () => process.env.APPLE_CLIENT_ID },
};
const cache = {};

async function getKey(p, kid) {
  let c = cache[p.jwks];
  if (!c || Date.now() - c.at > 3600000 || (!c.keys.some(k => k.kid === kid) && Date.now() - c.at > 60000)) {
    const r = await fetch(p.jwks, { signal: AbortSignal.timeout(5000) });
    if (!r.ok) throw new Error('jwks');
    c = cache[p.jwks] = { at: Date.now(), keys: (await r.json()).keys };
  }
  const k = c.keys.find(x => x.kid === kid);
  if (!k) throw new Error('kid');
  return crypto.createPublicKey({ key: k, format: 'jwk' });
}

async function login(provider, idToken) {
  const p = Object.hasOwn(PROVIDERS, provider) && PROVIDERS[provider];
  if (!p || !p.aud()) throw new Error('config');
  const [h, b, s] = String(idToken).split('.');
  const dec = (x) => JSON.parse(Buffer.from(x, 'base64url').toString());
  const head = dec(h), body = dec(b);
  if (head.alg !== 'RS256') throw new Error('alg');
  const ok = crypto.verify('RSA-SHA256', Buffer.from(h + '.' + b), await getKey(p, head.kid), Buffer.from(s, 'base64url'));
  if (!ok || !p.iss.includes(body.iss) || body.aud !== p.aud() || !(body.exp * 1000 > Date.now()) || !body.sub) throw new Error('token');
  const uid = provider[0] + crypto.createHash('sha256').update(body.sub).digest('hex').slice(0, 20);
  return { token: sign(uid), name: body.given_name || body.name || '' };
}

function sign(uid) { return uid + '.' + crypto.createHmac('sha256', SECRET).update(uid).digest('hex').slice(0, 32); }
function verify(token) {
  const t = String(token || ''), uid = t.split('.')[0], a = Buffer.from(t), b = Buffer.from(sign(uid));
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? uid : null;
}

function config() {
  const e = process.env;
  const ice = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }];
  if (e.TURN_URLS) ice.push({ urls: e.TURN_URLS.split(','), username: e.TURN_USER, credential: e.TURN_PASS });
  return { google: e.GOOGLE_CLIENT_ID || '', apple: e.APPLE_CLIENT_ID || '', ice };
}
module.exports = { login, config, sign, verify };
