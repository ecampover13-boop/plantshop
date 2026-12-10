const crypto = require('crypto');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const express = require('express');
const session = require('express-session');
const csrf = require('csurf');
const { pool } = require('./config/db');
const { locals } = require('./middlewares/auth');
const security = require('./middlewares/security');

const app = express();
app.disable('x-powered-by');                       // H-05
if (process.env.TRUST_PROXY) app.set('trust proxy', 1);
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(security);                                  // H-05
app.use(express.urlencoded({ extended: false }));
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

// H-04: sesiones en PostgreSQL (tabla "session"). Si el paquete no está instalado se avisa y se usa MemoryStore.
let store;
try {
  const PgStore = require('connect-pg-simple')(session);
  store = new PgStore({ pool, tableName: 'session', createTableIfMissing: true });
} catch (e) {
  console.warn('[AVISO] connect-pg-simple no está instalado: se usa MemoryStore y H-04 sigue abierto. Ejecuta: npm install');
}
app.use(session({
  store,
  name: 'connect.sid',
  secret: process.env.SESSION_SECRET || 'dev-secret',
  resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: process.env.COOKIE_SECURE === 'true', maxAge: 1000 * 60 * 60 * 8 }
}));
app.use(locals);
app.use(csrf());                                    // H-01: token por sesión exigido en todo POST
app.use((req, res, next) => { res.locals.csrfToken = req.csrfToken(); next(); });

app.use('/', require('./routes/shop'));
app.use('/', require('./routes/auth'));
app.use('/mfa', require('./routes/mfa'));
app.use('/cart', require('./routes/cart'));
app.use('/', require('./routes/orders'));
app.use('/admin', require('./routes/admin'));

app.use((req, res) => {                             // SC-05: 404 amigable también para peticiones JSON
  const wantsJson = req.xhr || req.headers.accept?.includes('json') || req.is('json');
  if (wantsJson) return res.status(404).json({ ok: false, error: 'El recurso solicitado no existe.' });
  res.status(404).render('error', { title: 'No encontrado', msg: 'Esta página no existe.' });
});
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);           // SC-05: si ya se envió la respuesta, no intentar enviar otra
  const wantsJson = req.xhr || req.headers.accept?.includes('json') || req.is('json');
  if (err.code === 'EBADCSRFTOKEN') {
    const text = 'La solicitud no incluye un token de seguridad válido. Recarga la página e inténtalo de nuevo.';
    if (wantsJson) return res.status(403).json({ ok: false, error: text });
    res.locals.flash = { type: 'error', title: 'Solicitud rechazada', text };
    return res.status(403).render('error', { title: 'Solicitud rechazada', msg: text });
  }
  // SC-05: el detalle técnico queda solo en el servidor, identificado con un código de referencia
  const ref = crypto.randomBytes(4).toString('hex').toUpperCase();
  console.error(`[ERROR ${ref}] ${new Date().toISOString()} ${req.method} ${req.originalUrl} usuario=${req.session?.user?.id ?? 'anónimo'}`, err);
  const text = 'Ocurrió un problema en el servidor. Inténtalo de nuevo en unos segundos.';
  if (wantsJson) return res.status(500).json({ ok: false, error: text, ref });
  res.locals.flash = { type: 'error', title: 'Error del servidor', text: `${text} Código de referencia: ${ref}` };
  res.status(500).render('error', { title: 'Error', msg: text, ref });
});

module.exports = app;
if (require.main === module) {
  const port = process.env.PORT || 3000;
  require('./config/migrate')().catch((e) => console.error('[AVISO] Migración MFA no aplicada:', e.message))
    .finally(() => app.listen(port, () => console.log('PlantShop en http://localhost:' + port)));
}
