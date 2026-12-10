const crypto = require('crypto');
const { pool, query } = require('../config/db');
const { flash, popup } = require('../middlewares/auth');
const { calcTotals } = require('../utils/money');
const { loadCart } = require('./cartController');

exports.checkoutForm = async (req, res, next) => {
  try {
    const cart = await loadCart(req.session.user.id);
    if (!cart.items.length) return res.redirect('/cart');
    const u = (await query('SELECT * FROM users WHERE id=$1', [req.session.user.id])).rows[0];
    res.render('checkout', { title: 'Checkout', cart, u, error: null });
  } catch (e) { next(e); }
};

exports.placeOrder = async (req, res, next) => {
  let client;                                  // la conexión se pide dentro del try: si la BD cae, el error llega a next()
  try {
    const { address, city, postal_code, phone, payment_method } = req.body;
    const uid = req.session.user.id;
    if (![address, city, postal_code, phone].every((v) => v && v.trim()) || !/^[0-9+\s\-]{7,20}$/.test(phone.trim())) {
      const cart = await loadCart(uid);
      const u = (await query('SELECT * FROM users WHERE id=$1', [uid])).rows[0];
      popup(res, 'error', 'Datos de envío incompletos o inválidos', 'Completa todos los datos de envío e ingresa un teléfono válido (solo números, +, espacios y guiones).');
      return res.status(400).render('checkout', { title: 'Checkout', cart, u, error: 'Completa todos los datos de envío con un teléfono válido.' });
    }
    client = await pool.connect();
    await client.query('BEGIN');
    // Bloquea las filas de producto para validar stock sin carreras.
    // SC-01: se bloquean siempre en el mismo orden (por id) para evitar interbloqueos entre compras simultáneas.
    const items = (await client.query(
      `SELECT ci.product_id, ci.quantity, p.name, p.price, p.stock FROM cart_items ci
       JOIN products p ON p.id=ci.product_id WHERE ci.user_id=$1 AND p.is_active
       ORDER BY p.id FOR UPDATE OF p`, [uid])).rows;
    if (!items.length) throw Object.assign(new Error('Tu carrito está vacío'), { user: true });
    for (const i of items) if (i.quantity > i.stock) throw Object.assign(new Error(`Stock insuficiente para "${i.name}" (quedan ${i.stock})`), { user: true });
    const total = calcTotals(items).total;                     // H-08: mismo cálculo que el carrito
    const tracking = 'PS-' + Date.now().toString(36).toUpperCase() + crypto.randomBytes(2).toString('hex').toUpperCase();
    const o = (await client.query(
      `INSERT INTO orders (tracking_number,user_id,total_amount,shipping_address,shipping_city,shipping_postal_code,contact_phone,payment_method)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [tracking, uid, total, address.trim(), city.trim(), postal_code.trim(), phone.trim(), payment_method === 'Transfer' ? 'Transfer' : payment_method === 'Cash' ? 'Cash' : 'Credit Card'])).rows[0];
    for (const i of items) {
      await client.query('INSERT INTO order_items (order_id,product_id,quantity,unit_price) VALUES ($1,$2,$3,$4)', [o.id, i.product_id, i.quantity, i.price]);
      // SC-01: el stock solo se descuenta si la cantidad alcanza; si no, se cancela toda la compra (ROLLBACK).
      const upd = await client.query(
        'UPDATE products SET stock=stock-$1, updated_at=NOW() WHERE id=$2 AND stock >= $1',
        [i.quantity, i.product_id]);
      if (upd.rowCount === 0) throw Object.assign(new Error(`Stock insuficiente para "${i.name}"`), { user: true });
    }
    await client.query('DELETE FROM cart_items WHERE user_id=$1', [uid]);
    await client.query('COMMIT');
    flash(req, 'success', '¡Pedido registrado!', `Tu pedido ${tracking} fue confirmado con éxito.`);
    res.redirect('/confirmation/' + o.id);
  } catch (e) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    if (e.user) { flash(req, 'error', 'No se pudo completar la compra', e.message); return res.redirect('/cart'); }
    next(e);
  } finally { if (client) client.release(); }
};

async function orderWithItems(id, user) {
  const o = (await query('SELECT * FROM orders WHERE id=$1' + (user.role === 'admin' ? '' : ' AND user_id=$2'), user.role === 'admin' ? [id] : [id, user.id])).rows[0];
  if (!o) return null;
  o.items = (await query('SELECT oi.*, p.name, p.image_url FROM order_items oi JOIN products p ON p.id=oi.product_id WHERE oi.order_id=$1', [o.id])).rows;
  return o;
}
exports.confirmation = async (req, res, next) => {
  try {
    const o = await orderWithItems(parseInt(req.params.id) || 0, req.session.user);
    if (!o) return res.status(404).render('error', { title: 'No encontrado', msg: 'Orden no encontrada.' });
    res.render('confirmation', { title: 'Pedido confirmado', o });
  } catch (e) { next(e); }
};
exports.allOrders = async (req, res, next) => {
  try {
    const r = await query(`SELECT o.*, (SELECT COALESCE(SUM(quantity),0)::int FROM order_items WHERE order_id=o.id) AS units FROM orders o WHERE user_id=$1 ORDER BY created_at DESC`, [req.session.user.id]);
    res.render('allorders', { title: 'Mis pedidos', orders: r.rows });
  } catch (e) { next(e); }
};
exports.tracking = async (req, res, next) => {
  try {
    const code = (req.query.code || '').trim();
    let o = null;
    if (code) {
      const r = await query('SELECT id FROM orders WHERE (tracking_number=$1 OR id::text=$1)' + (req.session.user.role === 'admin' ? '' : ' AND user_id=$2'),
        req.session.user.role === 'admin' ? [code.toUpperCase()] : [code.toUpperCase(), req.session.user.id]);
      if (r.rowCount) o = await orderWithItems(r.rows[0].id, req.session.user);
    }
    res.render('tracking', { title: 'Seguimiento', code, o });
  } catch (e) { next(e); }
};