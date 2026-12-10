// TOTP (RFC 6238) con HMAC-SHA1, 6 dígitos y paso de 30 s. Sin dependencias externas.
const crypto = require('crypto');
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP = 30, DIGITS = 6;

function base32Encode(buf) {
  let bits = 0, value = 0, out = '';
  for (const b of buf) { value = (value << 8) | b; bits += 8; while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
function base32Decode(str) {
  let bits = 0, value = 0; const out = [];
  for (const ch of str.replace(/=+$/, '').toUpperCase()) {
    const idx = B32.indexOf(ch); if (idx < 0) throw new Error('Base32 inválido');
    value = (value << 5) | idx; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}
const generateSecret = () => base32Encode(crypto.randomBytes(20));
function hotp(secret, counter, digits = DIGITS) {
  const buf = Buffer.alloc(8); buf.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', base32Decode(secret)).update(buf).digest();
  const o = h[h.length - 1] & 15;
  const code = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(code % 10 ** digits).padStart(digits, '0');
}
const stepAt = (ms = Date.now()) => Math.floor(ms / 1000 / STEP);
const totp = (secret, ms = Date.now(), digits = DIGITS) => hotp(secret, stepAt(ms), digits);
// Acepta la ventana ±1 paso y rechaza pasos ya usados (anti-replay). Devuelve {ok, step}.
function verify(secret, token, { lastStep = 0, window = 1, now = Date.now() } = {}) {
  const t = String(token || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(t)) return { ok: false };
  const cur = stepAt(now);
  for (let s = cur - window; s <= cur + window; s++) {
    if (s <= lastStep) continue;
    const exp = Buffer.from(hotp(secret, s)); const got = Buffer.from(t);
    if (crypto.timingSafeEqual(exp, got)) return { ok: true, step: s };
  }
  return { ok: false };
}
const keyuri = (account, issuer, secret) =>
  `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${DIGITS}&period=${STEP}`;
module.exports = { generateSecret, hotp, totp, verify, keyuri, stepAt, base32Encode, base32Decode };
