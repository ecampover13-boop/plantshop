const { query } = require('../config/db');
const { createLimiter } = require('../middlewares/rateLimit');
const { flash, popup } = require('../middlewares/auth');
const { finishLogin } = require('./authController');
const totp = require('../utils/totp');
const { encrypt, decrypt, sha256, newBackupCodes } = require('../utils/secrets');

const mfaLimiter = createLimiter({ windowMs: 60000, max: 5, onBlock: (req, res, secs) => {
  popup(res, 'error', 'Demasiados intentos', `Espera ${secs} segundos antes de volver a intentarlo.`);
  return res.status(429).render('mfa-verify', { title: 'Verificación en dos pasos', error: `Demasiados intentos. Espera ${secs} segundos.` });
} });
exports.mfaLimiter = mfaLimiter;

// Quién está operando: una sesión pendiente de segundo factor o un usuario ya autenticado.
const subject = (req) => req.session.pendingMfa || req.session.user || null;

exports.setupForm = async (req, res, next) => {
  try {
    const s = subject(req); if (!s) return res.redirect('/login');
    if (req.session.user?.mfa) { flash(req, 'info', 'MFA activo', 'Tu cuenta ya tiene verificación en dos pasos.'); return res.redirect('/'); }
    if (!req.session.mfaTempSecret) req.session.mfaTempSecret = totp.generateSecret();
    const secret = req.session.mfaTempSecret; const uri = totp.keyuri(s.email, 'PlantShop', secret);
    let qr = null; try { qr = await require('qrcode').toDataURL(uri); } catch (e) { /* sin qrcode: se muestra la clave manual */ }
    res.render('mfa-setup', { title: 'Activar verificación en dos pasos', secret, qr, enforced: !!req.session.pendingMfa, error: null });
  } catch (e) { next(e); }
};

exports.setupConfirm = async (req, res, next) => {
  try {
    const s = subject(req); const secret = req.session.mfaTempSecret;
    if (!s || !secret) return res.redirect('/mfa/setup');
    const v = totp.verify(secret, req.body.token);
    if (!v.ok) {
      popup(res, 'error', 'Código incorrecto', 'El código de 6 dígitos no es válido o expiró. Inténtalo con el código actual de tu aplicación.');
      return res.status(400).render('mfa-setup', { title: 'Activar verificación en dos pasos', secret, qr: null, enforced: !!req.session.pendingMfa, error: 'Código incorrecto.' });
    }
    const { codes, hashes } = newBackupCodes(8);
    await query('UPDATE users SET mfa_secret=$1, mfa_enabled=TRUE, mfa_last_step=$2, mfa_backup_hashes=$3 WHERE id=$4', [encrypt(secret), v.step, JSON.stringify(hashes), s.id]);
    delete req.session.mfaTempSecret;
    if (req.session.pendingMfa) { const p = req.session.pendingMfa; delete req.session.pendingMfa; req.session.user = { id: p.id, first_name: p.first_name, email: p.email, role: p.role, mfa: true }; }
    else req.session.user.mfa = true;
    popup(res, 'success', 'Verificación en dos pasos activada', 'Guarda tus códigos de respaldo: solo se muestran ahora.');
    res.render('mfa-backup', { title: 'Códigos de respaldo', codes, next: req.session.user.role === 'admin' ? '/admin' : '/' });
  } catch (e) { next(e); }
};

exports.verifyForm = (req, res) => res.render('mfa-verify', { title: 'Verificación en dos pasos', error: null });

exports.verify = async (req, res, next) => {
  try {
    const p = req.session.pendingMfa; if (!p) return res.redirect('/login');
    const r = await query('SELECT mfa_secret, mfa_last_step, mfa_backup_hashes FROM users WHERE id=$1', [p.id]);
    const u = r.rows[0]; if (!u || !u.mfa_secret) return res.redirect('/login');
    const raw = String(req.body.token || '').trim();
    let ok = false;
    if (/^\d{6}$/.test(raw.replace(/\s/g, ''))) {
      const v = totp.verify(decrypt(u.mfa_secret), raw, { lastStep: Number(u.mfa_last_step) || 0 });
      if (v.ok) { ok = true; await query('UPDATE users SET mfa_last_step=$1 WHERE id=$2', [v.step, p.id]); }
    } else if (raw) {
      const hashes = JSON.parse(u.mfa_backup_hashes || '[]'); const h = sha256(raw.toLowerCase());
      if (hashes.includes(h)) { ok = true; await query('UPDATE users SET mfa_backup_hashes=$1 WHERE id=$2', [JSON.stringify(hashes.filter((x) => x !== h)), p.id]); }
    }
    if (!ok) {
      mfaLimiter.fail(req);
      popup(res, 'error', 'Código incorrecto', 'El código no es válido. Usa el código actual de tu aplicación o un código de respaldo.');
      return res.status(401).render('mfa-verify', { title: 'Verificación en dos pasos', error: 'Código incorrecto.' });
    }
    mfaLimiter.reset(req);
    delete req.session.pendingMfa;
    finishLogin(req, res, { id: p.id, first_name: p.first_name, email: p.email, role: p.role }, p.returnTo, true);
  } catch (e) { next(e); }
};
