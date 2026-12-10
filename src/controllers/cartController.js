const { query } = require('../config/db');
const { calcTotals } = require('../utils/money');

async function loadCart(uid) {
  const r = await query(`SELECT ci.product_id, ci.quantity, p.name, p.price::float AS price, p.stock, p.image_url
    FROM cart_items ci JOIN products p ON p.id=ci.product_id WHERE ci.user_id=$1 AND p.is_active ORDER BY ci.added_at`, [uid]);
  const t = calcTotals(r.rows);                                     // H-08
  return { items: r.rows, subtotal: t.subtotal, tax: t.tax, total: t.total, count: r.rows.reduce((s, i) => s + i.quantity, 0) };
}
exports.loadCart = loadCart;

exports.view = async (req, res, next) => {
  try { res.render('cart', { title: 'Carrito', cart: await loadCart(req.session.user.id) }); } catch (e) { next(e); }
};

// H-02: la suma y la validación de stock ocurren en UNA sentencia SQL (sin lectura-modificación-escritura).
exports.add = async (req, res, next) => {
  try {
    const pid = parseInt(req.body.product_id); const qty = Math.max(1, parseInt(req.body.quantity) || 1);
    const p = (await query('SELECT stock, name FROM products WHERE id=$1 AND is_active', [pid])).rows[0];
    if (!p) return res.status(404).json({ ok: false, error: 'Producto no encontrado' });
    const r = await query(
      `INSERT INTO cart_items (user_id, product_id, quantity)
       SELECT $1::int, p.id, $3::int FROM products p WHERE p.id=$2::int AND p.is_active AND p.stock >= $3::int
       ON CONFLICT (user_id, product_id) DO UPDATE SET quantity = cart_items.quantity + EXCLUDED.quantity
         WHERE cart_items.quantity + EXCLUDED.quantity <= (SELECT stock FROM products WHERE id = EXCLUDED.product_id)
       RETURNING quantity`, [req.session.user.id, pid, qty]);
    if (!r.rowCount) return res.status(400).json({ ok: false, error: `Solo hay ${p.stock} unidades disponibles de «${p.name}»` });
    res.json({ ok: true, name: p.name, count: (await loadCart(req.session.user.id)).count });
  } catch (e) { next(e); }
};

exports.update = async (req, res, next) => {
  try {
    const pid = parseInt(req.body.product_id); const qty = parseInt(req.body.quantity);
    const p = (await query('SELECT stock FROM products WHERE id=$1', [pid])).rows[0];
    if (!p || !(qty > 0)) return res.status(400).json({ ok: false, error: 'Cantidad inválida' });
    if (qty > p.stock) return res.status(400).json({ ok: false, error: `Solo hay ${p.stock} unidades disponibles` });
    await query('UPDATE cart_items SET quantity=$1 WHERE user_id=$2 AND product_id=$3', [qty, req.session.user.id, pid]);
    res.json({ ok: true, cart: await loadCart(req.session.user.id) });
  } catch (e) { next(e); }
};

exports.remove = async (req, res, next) => {
  try {
    await query('DELETE FROM cart_items WHERE user_id=$1 AND product_id=$2', [req.session.user.id, parseInt(req.body.product_id)]);
    res.json({ ok: true, cart: await loadCart(req.session.user.id) });
  } catch (e) { next(e); }
};
