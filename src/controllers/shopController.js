const { query } = require('../config/db');
const { flash, popup } = require('../middlewares/auth');

exports.home = async (req, res, next) => {
  try {
    const [cats, featured, popular] = await Promise.all([
      query(`SELECT c.*, COUNT(p.id)::int AS total FROM categories c LEFT JOIN products p ON p.category_id=c.id AND p.is_active GROUP BY c.id ORDER BY total DESC LIMIT 6`),
      query(`SELECT * FROM products WHERE is_active AND is_featured ORDER BY id LIMIT 4`),
      query(`SELECT p.*, COALESCE(SUM(oi.quantity),0) AS sold FROM products p LEFT JOIN order_items oi ON oi.product_id=p.id WHERE p.is_active GROUP BY p.id ORDER BY sold DESC, p.id LIMIT 10`)
    ]);
    res.render('index', { title: 'PlantShop', cats: cats.rows, featured: featured.rows, popular: popular.rows });
  } catch (e) { next(e); }
};

exports.catalog = async (req, res, next) => {
  try {
    const { q = '', category = '', sort = 'new' } = req.query;
    const bounds = (await query('SELECT COALESCE(MIN(price),0)::float AS lo, COALESCE(MAX(price),0)::float AS hi FROM products WHERE is_active')).rows[0];
    let min = parseFloat(req.query.min); let max = parseFloat(req.query.max);
    if (!isNaN(min) && !isNaN(max) && min > max) [min, max] = [max, min];
    const params = []; const where = ['p.is_active'];
    if (q.trim()) { params.push('%' + q.trim() + '%'); where.push(`(p.name ILIKE $${params.length} OR p.description ILIKE $${params.length})`); }
    if (category) { params.push(category); where.push(`c.slug=$${params.length}`); }
    if (!isNaN(min)) { params.push(min); where.push(`p.price>=$${params.length}`); }
    if (!isNaN(max)) { params.push(max); where.push(`p.price<=$${params.length}`); }
    const order = { price_asc: 'p.price ASC', price_desc: 'p.price DESC', name: 'p.name ASC', new: 'p.created_at DESC, p.id DESC' }[sort] || 'p.id DESC';
    const products = await query(`SELECT p.*, c.name AS category_name FROM products p LEFT JOIN categories c ON c.id=p.category_id WHERE ${where.join(' AND ')} ORDER BY ${order}`, params);
    const cats = await query('SELECT c.name,c.slug,COUNT(p.id)::int AS total FROM categories c LEFT JOIN products p ON p.category_id=c.id AND p.is_active GROUP BY c.id ORDER BY c.name');
    res.render('category', { title: 'Catálogo', products: products.rows, cats: cats.rows, bounds, f: { q, category, sort, min: isNaN(min) ? bounds.lo : min, max: isNaN(max) ? bounds.hi : max } });
  } catch (e) { next(e); }
};

exports.product = async (req, res, next) => {
  try {
    const r = await query('SELECT p.*, c.name AS category_name, c.slug AS category_slug FROM products p LEFT JOIN categories c ON c.id=p.category_id WHERE p.id=$1 AND p.is_active', [parseInt(req.params.id) || 0]);
    if (!r.rowCount) return res.status(404).render('error', { title: 'No encontrado', msg: 'Producto no disponible.' });
    const p = r.rows[0];
    const related = await query('SELECT * FROM products WHERE is_active AND category_id=$1 AND id<>$2 LIMIT 4', [p.category_id, p.id]);
    const file = p.image_url.split('/').pop();
    p.gallery = [p.image_url, '/img/product/single-product/' + file];
    res.render('single-product', { title: p.name, p, related: related.rows });
  } catch (e) { next(e); }
};

exports.contactForm = (req, res) => res.render('contact', { title: 'Contacto', error: null, old: {} });
exports.contact = async (req, res, next) => {
  try {
    const { name, email, subject, message } = req.body;
    if (!name?.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || '') || !subject?.trim() || (message || '').trim().length < 10)
      { popup(res, 'error', 'No se pudo enviar el mensaje', 'Revisa los campos: nombre, correo válido, asunto y un mensaje de al menos 10 caracteres.'); return res.status(400).render('contact', { title: 'Contacto', error: 'Revisa los campos (mensaje de al menos 10 caracteres).', old: req.body }); }
    await query('INSERT INTO contact_messages (name,email,subject,message) VALUES ($1,$2,$3,$4)', [name.trim(), email, subject.trim(), message.trim()]);
    flash(req, 'success', '¡Mensaje enviado!', 'Gracias por escribirnos. Te responderemos pronto.');
    res.redirect('/contact');
  } catch (e) { next(e); }
};

exports.newsletter = async (req, res, next) => {
  try {
    const email = (req.body.email || '').toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ ok: false, error: 'Correo inválido' });
    await query('INSERT INTO newsletter_subscribers (email) VALUES ($1) ON CONFLICT DO NOTHING', [email]);
    res.json({ ok: true, message: '¡Suscripción confirmada!' });
  } catch (e) { next(e); }
};
