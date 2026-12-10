// Pruebas automatizadas de v1.0.1 (HTTP real contra la app Express) con BASE DE DATOS SIMULADA.
// Verifican los controles corregidos; NO sustituyen las pruebas contra PostgreSQL real.
process.env.SESSION_SECRET = 'test-secret'; process.env.TRUST_PROXY = '1'; process.env.MFA_REQUIRED = 'off'; process.env.NODE_ENV = 'test';
const path = require('path'); const fs = require('fs'); const Module = require('module');
const bcrypt = require('bcryptjs'); const totp = require('../src/utils/totp');

// ---------- BD simulada ----------
const fake = { failing: false, calls: [], users: [], orders: new Map() };
const query = async (text, params = []) => {
  fake.calls.push({ text, params });
  if (fake.failing) throw new Error('connection refused (BD detenida)');
  const t = text.replace(/\s+/g, ' ');
  const R = (rows) => ({ rows, rowCount: rows.length });
  if (/SUM\(quantity\)/.test(t)) return R([{ n: 0 }]);
  if (/FROM users WHERE email=\$1/.test(t) && /password_hash/.test(t)) return R(fake.users.filter((u) => u.email === params[0]));
  if (/SELECT 1 FROM users WHERE email/.test(t)) return R(fake.users.filter((u) => u.email === params[0]).map(() => ({ '?column?': 1 })));
  if (/INSERT INTO users/.test(t)) { const u = { id: fake.users.length + 1, first_name: params[0], last_name: params[1], email: params[2], password_hash: params[3], role: 'customer', mfa_enabled: false }; fake.users.push(u); return R([{ id: u.id, first_name: u.first_name, email: u.email, role: u.role }]); }
  if (/SELECT mfa_secret, mfa_last_step, mfa_backup_hashes FROM users WHERE id=\$1/.test(t)) return R(fake.users.filter((u) => u.id === params[0]));
  if (/UPDATE users SET mfa_secret/.test(t)) { const u = fake.users.find((x) => x.id === params[3]); Object.assign(u, { mfa_secret: params[0], mfa_enabled: true, mfa_last_step: params[1], mfa_backup_hashes: params[2] }); return R([]); }
  if (/UPDATE users SET mfa_last_step/.test(t)) { fake.users.find((x) => x.id === params[1]).mfa_last_step = params[0]; return R([]); }
  if (/UPDATE users SET mfa_backup_hashes/.test(t)) { fake.users.find((x) => x.id === params[1]).mfa_backup_hashes = params[0]; return R([]); }
  if (/SELECT \* FROM users WHERE id=\$1/.test(t)) return R(fake.users.filter((u) => u.id === params[0]));
  if (/SELECT status FROM orders WHERE id=\$1/.test(t)) return R(fake.orders.has(params[0]) ? [{ status: fake.orders.get(params[0]) }] : []);
  if (/UPDATE orders SET status/.test(t)) { fake.orders.set(params[1], params[0]); return R([]); }
  if (/SELECT \(SELECT COALESCE\(SUM\(total_amount\)/.test(t)) return R([{ sales: 0, pending: 0, products: 0, users: 0 }]);
  if (/COUNT\(\*\)::int AS n FROM/.test(t)) return R([{ n: 40 }]);
  if (/MIN\(price\)/.test(t)) return R([{ lo: 5, hi: 40 }]);
  if (/c\.slug AS category_slug/.test(t)) return R([{ id: 1, name: 'Jazmín', description: 'Planta aromática', care_instructions: 'Luz indirecta', price: 22, stock: 30, image_url: '/img/product/product_1.png', category_id: 1, category_name: 'Florales', category_slug: 'florales' }]);
  if (/SELECT stock, name FROM products/.test(t)) return R([{ stock: 10, name: 'Jazmín' }]);
  if (/INSERT INTO cart_items/.test(t)) return R([{ quantity: 1 }]);
  return R([]);
};
const dbPath = require.resolve('../src/config/db'); const m = new Module(dbPath); m.exports = { pool: {}, query }; m.loaded = true; require.cache[dbPath] = m;

fake.users.push({ id: 1, first_name: 'Cliente', last_name: 'Demo', email: 'cliente@plantshop.com', password_hash: bcrypt.hashSync('Cliente123!', 4), role: 'customer', mfa_enabled: false });
fake.users.push({ id: 2, first_name: 'Admin', last_name: 'PlantShop', email: 'admin@plantshop.com', password_hash: bcrypt.hashSync('Admin123!', 4), role: 'admin', mfa_enabled: false });

const app = require('../src/app'); const server = app.listen(0); const base = () => `http://127.0.0.1:${server.address().port}`;
let unhandled = 0; process.on('unhandledRejection', () => { unhandled++; });

// ---------- cliente HTTP con cookies ----------
let ipN = 10;
const client = () => {
  const jar = {}; const ip = `10.0.0.${ipN++}`;
  const cookie = () => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
  const req = async (method, url, { body, headers = {}, json } = {}) => {
    const h = { 'X-Forwarded-For': ip, Cookie: cookie(), ...headers }; let b;
    if (json) { h['Content-Type'] = 'application/json'; h.Accept = 'application/json'; b = JSON.stringify(json); }
    else if (body) { h['Content-Type'] = 'application/x-www-form-urlencoded'; b = new URLSearchParams(body).toString(); }
    const r = await fetch(base() + url, { method, headers: h, body: b, redirect: 'manual', signal: AbortSignal.timeout(8000) });
    for (const c of r.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); }
    return { status: r.status, headers: r.headers, loc: r.headers.get('location'), text: await r.text() };
  };
  const token = async (url = '/login') => /name="csrf-token" content="([^"]+)"/.exec((await req('GET', url)).text)[1];
  const post = async (url, body = {}, extra = {}) => req('POST', url, { body: { _csrf: await token(extra.tokenFrom || '/login'), ...body }, headers: extra.headers });
  const flashOf = (html) => { const m = /id="flash-data" hidden data-flash="([^"]*)"/.exec(html); return m ? JSON.parse(m[1].replace(/&#34;/g, '"').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')) : null; };
  return { req, token, post, flashOf, jar };
};

// ---------- registro de resultados ----------
const results = []; let current = null; const logs = {};
const begin = (id, name, file) => { current = { id, name, file, lines: [], ok: true }; logs[file] = current; results.push(current); };
const log = (s) => current.lines.push(s);
const check = (desc, cond, detail = '') => { current.lines.push(`${cond ? 'OK   ' : 'FALLA'} ${desc}${detail ? ' → ' + detail : ''}`); if (!cond) current.ok = false; };

(async () => {
  // TC-17 cabeceras de seguridad
  begin('TC-17', 'Cabeceras de seguridad HTTP', 'EV-TC17_cabeceras.log');
  let c = client(); let r = await c.req('GET', '/');
  for (const h of ['content-security-policy', 'x-content-type-options', 'x-frame-options', 'referrer-policy']) check(`cabecera ${h} presente`, !!r.headers.get(h), r.headers.get(h) || '');
  check('X-Powered-By ausente', !r.headers.get('x-powered-by'));

  // TC-15 CSRF
  begin('TC-15', 'CSRF sobre /checkout desde otro origen del mismo sitio', 'EV-TC15_csrf.log');
  c = client(); let lr = await c.post('/login', { email: 'cliente@plantshop.com', password: 'Cliente123!' });
  check('login del cliente (víctima) correcto', lr.status === 302, `HTTP ${lr.status} → ${lr.loc}`);
  const form = { address: 'Calle Larga 1', city: 'Cuenca', postal_code: '010101', phone: '0991111111', payment_method: 'Cash' };
  r = await c.req('POST', '/checkout', { body: form, headers: { Origin: 'http://localhost:4000', Referer: 'http://localhost:4000/csrf_ataque.html' } });
  check('POST /checkout sin token desde http://localhost:4000 → HTTP 403', r.status === 403, `HTTP ${r.status}`);
  r = await c.req('POST', '/checkout', { body: { ...form, _csrf: 'token-falso' }, headers: { Origin: 'http://localhost:4000' } });
  check('POST /checkout con token falso → HTTP 403', r.status === 403, `HTTP ${r.status}`);
  const tk = await c.token('/cart'); r = await c.req('POST', '/checkout', { body: { ...form, _csrf: tk, phone: 'abc' } });
  check('POST con token válido pasa la defensa CSRF (se valida el teléfono: HTTP 400)', r.status === 400, `HTTP ${r.status}`);
  r = await c.req('POST', '/cart/add', { json: { product_id: 1, quantity: 1 } });
  check('POST JSON /cart/add sin cabecera CSRF-Token → HTTP 403', r.status === 403, `HTTP ${r.status}`);
  r = await c.req('POST', '/cart/add', { json: { product_id: 1, quantity: 1 }, headers: { 'CSRF-Token': tk } });
  check('POST JSON /cart/add con cabecera CSRF-Token → HTTP 200', r.status === 200, `HTTP ${r.status}`);

  // TC-05 fuerza bruta
  begin('TC-05', 'Fuerza bruta contra /login (5 intentos por minuto)', 'EV-TC05_fuerza_bruta.log');
  c = client(); const tkn = await c.token(); const codes = [];
  for (let i = 1; i <= 20; i++) { const x = await c.req('POST', '/login', { body: { _csrf: tkn, email: 'cliente@plantshop.com', password: 'incorrecta' + i } }); codes.push(x.status); log(`intento ${i}: HTTP ${x.status}`); }
  check('intentos 1 a 5 → HTTP 401', codes.slice(0, 5).every((s) => s === 401), codes.slice(0, 5).join(','));
  check('intentos 6 a 20 → HTTP 429', codes.slice(5).every((s) => s === 429), `${codes.slice(5).filter((s) => s === 429).length} de 15 bloqueados`);
  const ok1 = await c.req('POST', '/login', { body: { _csrf: tkn, email: 'cliente@plantshop.com', password: 'Cliente123!' } });
  check('la contraseña correcta también se rechaza durante el bloqueo (HTTP 429)', ok1.status === 429, `HTTP ${ok1.status}`);
  const other = client(); lr = await other.post('/login', { email: 'cliente@plantshop.com', password: 'Cliente123!' });
  check('otra IP no queda bloqueada', lr.status === 302, `HTTP ${lr.status}`);

  // TC-14 recuperación ante caída de BD (H-06)
  begin('TC-14', 'Caída de la base de datos: el proceso no termina', 'EV-TC14_recuperacion.log');
  c = client(); await c.post('/login', { email: 'cliente@plantshop.com', password: 'Cliente123!' });
  const before = unhandled; fake.failing = true;
  r = await c.req('GET', '/category'); log(`con la BD caída: GET /category → HTTP ${r.status}`);
  check('respuesta HTTP 500 controlada (el servidor sigue respondiendo)', r.status === 500, `HTTP ${r.status}`);
  check('sin rechazos de promesa no controlados', unhandled === before, `unhandledRejection = ${unhandled - before}`);
  fake.failing = false; r = await c.req('GET', '/');
  check('al restablecer la BD el siguiente request funciona sin reiniciar', r.status === 200, `HTTP ${r.status}`);

  // TC-19 máquina de estados
  begin('TC-19', 'Máquina de estados del pedido', 'EV-TC19_estados.log');
  c = client(); await c.post('/admin/login', { email: 'admin@plantshop.com', password: 'Admin123!' }, { tokenFrom: '/admin/login' });
  const tkA = await c.token('/admin');
  const trans = [['Confirmed', 'shipped', 302], ['Shipped', 'delivered', 302], ['Confirmed', 'cancel', 302], ['Delivered', 'shipped', 409], ['Cancelled', 'shipped', 409], ['Delivered', 'cancel', 409], ['Shipped', 'cancel', 409]];
  let n = 100;
  for (const [from, act, exp] of trans) { n++; fake.orders.set(n, from); r = await c.req('POST', `/admin/orders/${n}/${act}`, { body: { _csrf: tkA } }); log(`${from} → ${act}: HTTP ${r.status} (estado final ${fake.orders.get(n)})`);
    check(`${from} → ${act} responde HTTP ${exp}`, r.status === exp, `HTTP ${r.status}`); if (exp === 409) check('el estado no cambia', fake.orders.get(n) === from); }

  // TC-18 contraseñas y popups de registro/ingreso
  begin('TC-18', 'Política de contraseñas y ventanas emergentes', 'EV-TC18_password_popups.log');
  c = client(); r = await c.post('/register', { first_name: 'Ana', last_name: 'Prueba', email: 'ana@mail.com', password: '12345678', confirm: '12345678' });
  check('«12345678» rechazada (HTTP 400)', r.status === 400, `HTTP ${r.status}`); let f = c.flashOf(r.text);
  check('ventana emergente de error en el registro', f && f.type === 'error', f && `${f.title}: ${f.text}`);
  r = await c.post('/register', { first_name: 'Ana', last_name: 'Prueba', email: 'ana@mail.com', password: 'abcdefgh', confirm: 'abcdefgh' });
  check('contraseña sin números rechazada', r.status === 400);
  r = await c.post('/register', { first_name: 'Ana', last_name: 'Prueba', email: 'ana@mail.com', password: 'Planta2026', confirm: 'Planta2026' });
  check('registro válido → redirección', r.status === 302, `HTTP ${r.status} → ${r.loc}`);
  r = await c.req('GET', '/'); f = c.flashOf(r.text);
  check('ventana emergente «¡Registro exitoso!»', f && f.type === 'success' && /Registro exitoso/.test(f.title), f && `${f.title}: ${f.text}`);
  r = await c.post('/logout', {}, { tokenFrom: '/' }); r = await c.req('GET', '/'); f = c.flashOf(r.text);
  check('ventana emergente al cerrar sesión', f && f.type === 'info', f && f.title);
  r = await c.post('/login', { email: 'ana@mail.com', password: 'mala-clave' });
  f = c.flashOf(r.text); check('contraseña incorrecta → HTTP 401 con ventana de error', r.status === 401 && f && f.type === 'error', f && f.text);
  r = await c.post('/login', { email: 'ana@mail.com', password: 'Planta2026' }); r = await c.req('GET', '/'); f = c.flashOf(r.text);
  check('ingreso correcto → ventana «¡Bienvenido!»', f && f.type === 'success' && /Bienvenido/.test(f.title), f && f.title);

  // MFA TOTP
  begin('CH-MFA', 'MFA TOTP: enrolamiento, verificación, anti-replay y códigos de respaldo', 'EV-CH_mfa.log');
  process.env.MFA_REQUIRED = 'admin'; c = client();
  r = await c.post('/admin/login', { email: 'admin@plantshop.com', password: 'Admin123!' }, { tokenFrom: '/admin/login' });
  check('el administrador sin MFA es dirigido a /mfa/setup', r.status === 302 && r.loc === '/mfa/setup', `HTTP ${r.status} → ${r.loc}`);
  r = await c.req('GET', '/admin'); check('/admin no es accesible antes del segundo factor', r.status === 302 && /admin\/login/.test(r.loc || ''), `HTTP ${r.status} → ${r.loc}`);
  r = await c.req('GET', '/mfa/setup'); const secret = /<code>([A-Z2-7]{32})<\/code>/.exec(r.text)[1]; log(`clave manual mostrada: ${secret.slice(0, 4)}…(32 caracteres)`);
  let tkm = /name="csrf-token" content="([^"]+)"/.exec(r.text)[1];
  r = await c.req('POST', '/mfa/setup', { body: { _csrf: tkm, token: '000000' } }); check('código incorrecto en el enrolamiento → HTTP 400', r.status === 400, `HTTP ${r.status}`);
  const code = totp.totp(secret); r = await c.req('POST', '/mfa/setup', { body: { _csrf: tkm, token: code } });
  check('código correcto activa la MFA (HTTP 200) y muestra códigos de respaldo', r.status === 200 && /Códigos de respaldo/.test(r.text), `HTTP ${r.status}`);
  const backup = [...r.text.matchAll(/<code class="d-block[^>]*>([0-9a-f]{4}-[0-9a-f]{4})<\/code>/g)].map((x) => x[1]); check('8 códigos de respaldo generados', backup.length === 8, `${backup.length}`);
  const adminUser = fake.users.find((u) => u.id === 2);
  check('el secreto TOTP se guarda cifrado (no aparece en claro)', adminUser.mfa_secret && !adminUser.mfa_secret.includes(secret));
  r = await c.req('GET', '/admin'); check('tras activar MFA, /admin es accesible (HTTP 200)', r.status === 200, `HTTP ${r.status}`);
  await c.post('/logout', {}, { tokenFrom: '/admin' });
  r = await c.post('/admin/login', { email: 'admin@plantshop.com', password: 'Admin123!' }, { tokenFrom: '/admin/login' });
  check('con MFA activa, el login pide verificación (/mfa/verify)', r.loc === '/mfa/verify', `→ ${r.loc}`);
  tkm = await c.token('/mfa/verify');
  r = await c.req('POST', '/mfa/verify', { body: { _csrf: tkm, token: code } }); check('el código ya usado se rechaza (anti-replay, HTTP 401)', r.status === 401, `HTTP ${r.status}`);
  const next = totp.totp(secret, Date.now() + 30000); r = await c.req('POST', '/mfa/verify', { body: { _csrf: tkm, token: next } });
  check('un código válido de un paso posterior ingresa (HTTP 302)', r.status === 302 && r.loc === '/admin', `HTTP ${r.status} → ${r.loc}`);
  await c.post('/logout', {}, { tokenFrom: '/admin' }); await c.post('/admin/login', { email: 'admin@plantshop.com', password: 'Admin123!' }, { tokenFrom: '/admin/login' });
  tkm = await c.token('/mfa/verify'); r = await c.req('POST', '/mfa/verify', { body: { _csrf: tkm, token: backup[0] } });
  check('un código de respaldo permite ingresar (HTTP 302)', r.status === 302, `HTTP ${r.status}`);
  await c.post('/logout', {}, { tokenFrom: '/admin' }); await c.post('/admin/login', { email: 'admin@plantshop.com', password: 'Admin123!' }, { tokenFrom: '/admin/login' });
  tkm = await c.token('/mfa/verify'); r = await c.req('POST', '/mfa/verify', { body: { _csrf: tkm, token: backup[0] } });
  check('el mismo código de respaldo no sirve dos veces (HTTP 401)', r.status === 401, `HTTP ${r.status}`);
  const lim = client(); await lim.post('/admin/login', { email: 'admin@plantshop.com', password: 'Admin123!' }, { tokenFrom: '/admin/login' }); const tl = await lim.token('/mfa/verify'); const cs = [];
  for (let i = 0; i < 8; i++) cs.push((await lim.req('POST', '/mfa/verify', { body: { _csrf: tl, token: '111111' } })).status);
  check('fuerza bruta sobre /mfa/verify: 5 × 401 y después 429', cs.slice(0, 5).every((s) => s === 401) && cs.slice(5).every((s) => s === 429), cs.join(','));
  process.env.MFA_REQUIRED = 'off';

  // Vectores RFC 6238
  begin('TC-MFA-RFC', 'TOTP frente a los vectores de la RFC 6238 (SHA-1)', 'EV-CH_totp_rfc6238.log');
  const sec = totp.base32Encode(Buffer.from('12345678901234567890'));
  for (const [t, exp] of [[59, '94287082'], [1111111109, '07081804'], [1111111111, '14050471'], [1234567890, '89005924'], [2000000000, '69279037']]) { const got = totp.hotp(sec, Math.floor(t / 30), 8); check(`T=${t} → ${exp}`, got === exp, got); }

  // Cálculo monetario, consulta atómica y paginación
  Object.assign(fake.users.find((u) => u.id === 2), { mfa_enabled: false, mfa_secret: null });
  begin('TC-MISC', 'Redondeo único, suma atómica en SQL y paginación', 'EV-TC_misc.log');
  const { calcTotals } = require('../src/utils/money');
  for (const items of [[{ price: 10.10, quantity: 1 }], [{ price: 22, quantity: 1 }, { price: 15, quantity: 2 }], [{ price: 0.33, quantity: 3 }]]) { const t = calcTotals(items); check(`subtotal ${t.subtotal} + IVA ${t.tax} = total ${t.total}`, Math.abs(t.subtotal + t.tax - t.total) < 1e-9); }
  c = client(); await c.post('/login', { email: 'cliente@plantshop.com', password: 'Cliente123!' }); const tcz = await c.token('/cart'); fake.calls.length = 0;
  await c.req('POST', '/cart/add', { json: { product_id: 1, quantity: 1 }, headers: { 'CSRF-Token': tcz } });
  const ins = fake.calls.find((x) => /INSERT INTO cart_items/.test(x.text));
  check('agregar al carrito usa una sola sentencia con ON CONFLICT … suma y límite de stock', ins && /ON CONFLICT/.test(ins.text) && /cart_items\.quantity \+ EXCLUDED\.quantity\s+<=/.test(ins.text));
  c = client(); await c.post('/admin/login', { email: 'admin@plantshop.com', password: 'Admin123!' }, { tokenFrom: '/admin/login' }); fake.calls.length = 0;
  r = await c.req('GET', '/admin/products?page=2'); const pg = fake.calls.find((x) => /FROM products p LEFT JOIN categories/.test(x.text));
  log('GET /admin/products?page=2 → HTTP ' + r.status + ' ' + (r.loc || '')); check('listado de productos paginado: LIMIT 15 OFFSET 15', r.status === 200 && pg && pg.params[0] === 15 && pg.params[1] === 15, pg && JSON.stringify(pg.params));
  r = await c.req('GET', '/admin/products'); log('GET /admin/products → HTTP ' + r.status); check('el menú resalta «Productos» en /admin/products', /<a class="on" href="\/admin\/products">/.test(r.text));
  r = await c.req('GET', '/admin/products/new'); check('el menú resalta «Productos» también en subrutas', /<a class="on" href="\/admin\/products">/.test(r.text));

  // Humo: todas las páginas principales se renderizan sin error y con token CSRF y ventana emergente
  begin('TC-SMOKE', 'Renderizado de páginas (humo) y compilación de plantillas EJS', 'EV-TC_humo.log');
  const ejs = require('ejs'); let nTpl = 0;
  (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (f.endsWith('.ejs')) { try { ejs.compile(fs.readFileSync(f, 'utf8'), { filename: f, views: [path.join(__dirname, '../src/views')] }); nTpl++; } catch (err) { check(`plantilla ${path.relative(path.join(__dirname, '..'), f)} compila`, false, err.message.split('\n')[0]); } } } })(path.join(__dirname, '../src/views'));
  check(`${nTpl} plantillas EJS compilan sin errores de sintaxis`, current.ok);
  c = client();
  for (const [url, exp] of [['/', 200], ['/category', 200], ['/product/1', 200], ['/contact', 200], ['/register', 200], ['/login', 200], ['/admin/login', 200], ['/no-existe', 404]]) { r = await c.req('GET', url); check(`GET ${url} → HTTP ${exp}`, r.status === exp, `HTTP ${r.status}`); if (r.status === 200) check(`   ${url} incluye meta csrf-token y ventana emergente (#psModal)`, /name="csrf-token"/.test(r.text) && /id="psModal"/.test(r.text)); }
  await c.post('/login', { email: 'cliente@plantshop.com', password: 'Cliente123!' });
  for (const [url, exp] of [['/cart', 200], ['/allorders', 200], ['/tracking', 200], ['/checkout', 302]]) { r = await c.req('GET', url); check(`cliente: GET ${url} → HTTP ${exp}`, r.status === exp, `HTTP ${r.status}`); }
  c = client(); await c.post('/admin/login', { email: 'admin@plantshop.com', password: 'Admin123!' }, { tokenFrom: '/admin/login' });
  for (const url of ['/admin', '/admin/products', '/admin/products/new', '/admin/orders', '/admin/users']) { r = await c.req('GET', url); check(`admin: GET ${url} → HTTP 200`, r.status === 200, `HTTP ${r.status}`); }
  r = await client().req('GET', '/admin'); check('anónimo: GET /admin → redirección a /admin/login', r.status === 302 && r.loc === '/admin/login', `HTTP ${r.status} → ${r.loc}`);

  // ---------- salida ----------
  const dir = path.join(__dirname, 'resultados'); fs.mkdirSync(dir, { recursive: true });
  const head = 'PlantShop v1.0.1 · pruebas automatizadas con BD SIMULADA (no sustituyen pruebas contra PostgreSQL)\n';
  let summary = head + new Date().toISOString() + '\n\n';
  for (const t of results) { fs.writeFileSync(path.join(dir, t.file), head + `${t.id} · ${t.name}\n\n` + t.lines.join('\n') + `\n\nRESULTADO: ${t.ok ? 'APROBADO' : 'FALLIDO'}\n`); summary += `${t.ok ? 'APROBADO' : 'FALLIDO '}  ${t.id}  ${t.name}\n`; console.log(`${t.ok ? 'APROBADO' : 'FALLIDO '}  ${t.id}  ${t.name}`); if (!t.ok) t.lines.filter((l) => l.startsWith('FALLA')).forEach((l) => console.log('   ' + l)); }
  fs.writeFileSync(path.join(dir, 'resumen.txt'), summary);
  server.close(); process.exit(results.every((t) => t.ok) ? 0 : 1);
})().catch((e) => { console.error('Error en las pruebas:', e); process.exit(2); });
