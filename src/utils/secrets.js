// Cifrado en reposo (AES-256-GCM) del secreto TOTP y hash de códigos de respaldo.
const crypto = require('crypto');
const key = () => crypto.createHash('sha256').update(process.env.MFA_ENC_KEY || process.env.SESSION_SECRET || 'dev-secret').digest();
function encrypt(text) {
  const iv = crypto.randomBytes(12); const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString('base64')).join('.');
}
function decrypt(blob) {
  const [iv, tag, enc] = blob.split('.').map((s) => Buffer.from(s, 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', key(), iv); d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString('utf8');
}
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
function newBackupCodes(n = 8) {
  const codes = Array.from({ length: n }, () => { const h = crypto.randomBytes(4).toString('hex'); return `${h.slice(0, 4)}-${h.slice(4)}`; });
  return { codes, hashes: codes.map(sha256) };
}
module.exports = { encrypt, decrypt, sha256, newBackupCodes };
