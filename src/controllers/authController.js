const bcrypt = require('bcryptjs');
const { query } = require('../config/db');
const { createLimiter } = require('../middlewares/rateLimit');
const { flash, popup } = require('../middlewares/auth');
const { mfaRequiredFor } = require('../config/security');
const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// H-07: política de contraseñas (longitud, letras y números, lista de contraseñas comunes).
const COMMON = ['12345678', '123456789', '1234567890', 'password', 'password1', 'qwerty123', 'qwertyuiop', 'abc12345', 'admin123', 'iloveyou', '11111111', '00000000', 'contraseña', 'contrasena1', 'plantshop', 'bienvenido1'];
function passwordError(pw, email) {
  if (!pw || pw.length < 8) return 'La contraseña debe tener al menos 8 caracteres.';
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'La contraseña debe combinar letras y números.';
  if (COMMON.includes(pw.toLowerCase())) return 'Esa contraseña es demasiado común. Elige otra.';
  if (email && pw.toLowerCase().includes(String(email).split('@')[0].toLowerCase()) && String(email).split('@')[0].length >= 4) return 'La contraseña no debe contener tu correo.';
  return null;
}
exports.passwordError = passwordError;

const renderLogin = (res, status, admin, error, email) => {
  popup(res, 'error', 'No se pudo ingresar', error);
  return res.status(status).render('login', { title: admin ? 'Admin' : 'Ingresar', admin, error, email: email || '' });
};
// H-03: 5 intentos fallidos por minuto y por IP; el sexto recibe HTTP 429.
const loginLimiter = createLimiter({ windowMs: 60000, max: 5, onBlock: (req, res, secs) =>
  renderLogin(res, 429, req.path.startsWith('/admin'), `Demasiados intentos de inicio de sesión. Inténtalo de nuevo en ${secs} segundos.`, req.body && req.body.email) });
exports.loginLimiter = loginLimiter;

exports.loginForm = (req, res) => res.render('login', { title: 'Ingresar', admin: false, error: null, email: '' });
exports.adminLoginForm = (req, res) => res.render('login', { title: 'Admin', admin: true, error: null, email: '' });
exports.registerForm = (req, res) => res.render('register', { title: 'Crear cuenta', old: {}, error: null });

exports.register = async (req, res, next) => {
  try {
    const { first_name, last_name, email, password, confirm, phone } = req.body;
    let error = null;
    if (!first_name?.trim() || !last_name?.trim()) error = 'Nombre y apellido son obligatorios.';
    else if (!emailRe.test(email || '')) error = 'El correo electrónico no es válido.';
    else if (passwordError(password, email)) error = passwordError(password, email);
    else if (password !== confirm) error = 'Las contraseñas no coinciden.';
    if (!error) {
      const dup = await query('SELECT 1 FROM users WHERE email=$1', [email.toLowerCase()]);
      if (dup.rowCount) error = 'Ese correo ya está registrado. Inicia sesión o usa otro correo.';
    }
    if (error) { popup(res, 'error', 'No se pudo registrar', error); return res.status(400).render('register', { title: 'Crear cuenta', old: req.body, error }); }
    const hash = await bcrypt.hash(password, 12);
    const r = await query(
      `INSERT INTO users (first_name,last_name,email,password_hash,phone) VALUES ($1,$2,$3,$4,$5) RETURNING id,first_name,email,role`,
      [first_name.trim(), last_name.trim(), email.toLowerCase(), hash, phone || null]);
    req.session.regenerate((err) => {
      if (err) return next(err);
      req.session.user = { ...r.rows[0], mfa: false };
      flash(req, 'success', '¡Registro exitoso!', `Tu cuenta fue creada. Bienvenido, ${r.rows[0].first_name}.`);
      res.redirect('/');
    });
  } catch (e) { next(e); }
};

function finishLogin(req, res, base, returnTo, mfa) {
  req.session.user = { ...base, mfa };
  flash(req, 'success', '¡Bienvenido!', `Ingresaste correctamente, ${base.first_name}.`);
  res.redirect(base.role === 'admin' ? '/admin' : (returnTo || '/'));
}
exports.finishLogin = finishLogin;

exports.login = (adminOnly) => async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const r = await query('SELECT id,first_name,email,role,password_hash,mfa_enabled FROM users WHERE email=$1', [(email || '').toLowerCase()]);
    const u = r.rows[0];
    const ok = u && (await bcrypt.compare(password || '', u.password_hash)) && (!adminOnly || u.role === 'admin');
    if (!ok) {
      loginLimiter.fail(req);
      return renderLogin(res, 401, adminOnly, 'Correo o contraseña incorrectos. Verifica tus datos e inténtalo de nuevo.', email);
    }
    loginLimiter.reset(req);
    const returnTo = req.session.returnTo;
    req.session.regenerate((err) => {
      if (err) return next(err);
      const base = { id: u.id, first_name: u.first_name, email: u.email, role: u.role };
      if (u.mfa_enabled) { req.session.pendingMfa = { ...base, returnTo }; return res.redirect('/mfa/verify'); }
      if (mfaRequiredFor(u.role)) { req.session.pendingMfa = { ...base, returnTo, enroll: true }; return res.redirect('/mfa/setup'); }
      finishLogin(req, res, base, returnTo, false);
    });
  } catch (e) { next(e); }
};

exports.logout = (req, res, next) => {
  req.session.regenerate((err) => {
    if (err) return next(err);
    flash(req, 'info', 'Sesión cerrada', 'Saliste de tu cuenta correctamente.');
    res.redirect('/');
  });
};
