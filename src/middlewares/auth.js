const { query } = require('../config/db');
const { TAX } = require('../utils/money');
const STATUS_ES = { Confirmed: 'Pendiente', Shipped: 'Enviado', Delivered: 'Entregado', Cancelled: 'Cancelado' };

// Mensajes emergentes: se guardan en sesión (redirecciones) o en res.locals (render directo).
const flash = (req, type, title, text) => { req.session.flash = { type, title, text }; };
const popup = (res, type, title, text) => { res.locals.flash = { type, title, text }; };

// H-06: la consulta del contador va dentro de try/catch; un fallo de BD llega al manejador de errores
// de Express en lugar de terminar el proceso por un rechazo no controlado.
exports.locals = async (req, res, next) => {
  try {
    res.locals.user = req.session.user || null;
    res.locals.flash = req.session.flash || null;
    res.locals.TAX = TAX;
    res.locals.csrfToken = '';
    res.locals.statusEs = (s) => STATUS_ES[s] || s;
    res.locals.money = (n) => '$' + Number(n).toFixed(2);
    res.locals.path = req.path;
    delete req.session.flash;
    res.locals.cartCount = 0;
    if (req.session.user) {
      const r = await query('SELECT COALESCE(SUM(quantity),0)::int AS n FROM cart_items WHERE user_id=$1', [req.session.user.id]);
      res.locals.cartCount = r.rows[0].n;
    }
    next();
  } catch (e) { next(e); }
};
exports.requireLogin = (req, res, next) => {
  if (req.session.user) return next();
  if (req.xhr || req.headers.accept?.includes('json') || req.is('json'))
    return res.status(401).json({ ok: false, login: true, error: 'Inicia sesión para continuar' });
  req.session.returnTo = req.originalUrl;
  flash(req, 'warning', 'Inicia sesión', 'Debes ingresar para continuar.');
  res.redirect('/login');
};
exports.requireAdmin = (req, res, next) =>
  req.session.user && req.session.user.role === 'admin' ? next() : res.redirect('/admin/login');
exports.flash = flash; exports.popup = popup; exports.TAX = TAX;
