const { query } = require('../config/db');
const { flash, popup } = require('../middlewares/auth');
const PAGE = 15;                                                    // H-10: listados paginados
const pageOf = (req) => Math.max(1, parseInt(req.query.page) || 1);
const pager = (page, total, base) => ({ page, pages: Math.max(1, Math.ceil(total / PAGE)), base, total });
const render = (res, view, data, status = 200) => res.status(status).render('admin/' + view, data);
const wantsJson = (req) => req.xhr || req.headers.accept?.includes('json') || req.is('json');

exports.dashboard = async (req, res, next) => {
  try {
    const [s, recent] = await Promise.all([
      query(`SELECT (SELECT COALESCE(SUM(total_amount),0) FROM orders WHERE status<>'Cancelled')::float AS sales,
                    (SELECT COUNT(*) FROM orders WHERE status='Confirmed')::int AS pending,
                    (SELECT COUNT(*) FROM products)::int AS products,
                    (SELECT COUNT(*) FROM users WHERE role='customer')::int AS users`),
      query(`SELECT o.*, u.first_name||' '||u.last_name AS customer FROM orders o JOIN users u ON u.id=o.user_id ORDER BY o.created_at DESC LIMIT 8`)
    ]);
    render(res, 'index', { title: 'Dashboard', s: s.rows[0], recent: recent.rows });
  } catch (e) { next(e); }
};

exports.products = async (req, res, next) => {
  try {
    const page = pageOf(req);
    const total = (await query('SELECT COUNT(*)::int AS n FROM products')).rows[0].n;
    const r = await query('SELECT p.*, c.name AS category_name FROM products p LEFT JOIN categories c ON c.id=p.category_id ORDER BY p.id DESC LIMIT $1 OFFSET $2', [PAGE, (page - 1) * PAGE]);
    render(res, 'products', { title: 'Productos', products: r.rows, pager: pager(page, total, '/admin/products') });
  } catch (e) { next(e); }
};
async function formData(id) {
  const cats = (await query('SELECT id,name FROM categories ORDER BY name')).rows;
  const p = id ? (await query('SELECT * FROM products WHERE id=$1', [id])).rows[0] : null;
  return { cats, p };
}
exports.productForm = async (req, res, next) => {
  try {
    const id = req.params.id ? parseInt(req.params.id) : null;
    const d = await formData(id);
    if (id && !d.p) { flash(req, 'warning', 'No encontrado', 'El producto no existe.'); return res.redirect('/admin/products'); }
    render(res, 'product-form', { title: id ? 'Editar producto' : 'Nuevo producto', ...d, error: null });
  } catch (e) { next(e); }
};
exports.saveProduct = async (req, res, next) => {
  try {
    const id = req.params.id ? parseInt(req.params.id) : null;
    const b = req.body; const price = parseFloat(b.price); const stock = parseInt(b.stock);
    if (!b.name?.trim() || !b.description?.trim() || !(price >= 0) || !(stock >= 0)) {
      const d = await formData(id); const error = 'Nombre, descripción, precio (≥ 0) y stock (≥ 0) válidos son obligatorios.';
      popup(res, 'error', 'No se pudo guardar el producto', error);
      return render(res, 'product-form', { title: 'Producto', ...d, p: { id, ...b }, error }, 400);
    }
    const v = [b.category_id || null, b.name.trim(), b.description.trim(), b.care_instructions || null, price, stock, b.image_url?.trim() || '/img/product/product_1.png', b.is_featured === 'on', b.is_active === 'on'];
    if (id) await query('UPDATE products SET category_id=$1,name=$2,description=$3,care_instructions=$4,price=$5,stock=$6,image_url=$7,is_featured=$8,is_active=$9,updated_at=NOW() WHERE id=$10', [...v, id]);
    else await query('INSERT INTO products (category_id,name,description,care_instructions,price,stock,image_url,is_featured,is_active) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)', v);
    flash(req, 'success', id ? 'Producto actualizado' : '¡Producto registrado!', `«${b.name.trim()}» se guardó correctamente.`);
    res.redirect('/admin/products');
  } catch (e) { next(e); }
};
exports.deleteProduct = async (req, res, next) => {
  try {
    const id = parseInt(req.params.id);
    const used = await query('SELECT 1 FROM order_items WHERE product_id=$1 LIMIT 1', [id]);
    if (used.rowCount) { await query('UPDATE products SET is_active=FALSE WHERE id=$1', [id]); flash(req, 'warning', 'Producto desactivado', 'Tiene pedidos asociados: se desactivó en lugar de eliminarse.'); }
    else { await query('DELETE FROM products WHERE id=$1', [id]); flash(req, 'success', 'Producto eliminado', 'El producto se eliminó correctamente.'); }
    res.redirect('/admin/products');
  } catch (e) { next(e); }
};

async function loadOrders(page) {
  const total = (await query('SELECT COUNT(*)::int AS n FROM orders')).rows[0].n;
  const r = await query(`SELECT o.*, u.first_name||' '||u.last_name AS customer, u.email,
    (SELECT string_agg(p.name||' ×'||oi.quantity, ', ') FROM order_items oi JOIN products p ON p.id=oi.product_id WHERE oi.order_id=o.id) AS detail
    FROM orders o JOIN users u ON u.id=o.user_id ORDER BY o.created_at DESC LIMIT $1 OFFSET $2`, [PAGE, (page - 1) * PAGE]);
  return { title: 'Pedidos', orders: r.rows, pager: pager(page, total, '/admin/orders') };
}
exports.orders = async (req, res, next) => { try { render(res, 'orders', await loadOrders(pageOf(req))); } catch (e) { next(e); } };

// T-04: máquina de estados del pedido validada en el servidor.
const VALID = { Confirmed: ['Shipped', 'Cancelled'], Shipped: ['Delivered'], Delivered: [], Cancelled: [] };
const LABEL = { Shipped: 'Enviado', Delivered: 'Entregado', Cancelled: 'Cancelado', Confirmed: 'Pendiente' };
exports.VALID = VALID;
exports.setStatus = (status) => async (req, res, next) => {
  try {
    const orderId = parseInt(req.params.id);
    const cur = await query('SELECT status FROM orders WHERE id=$1', [orderId]);
    if (!cur.rowCount) {
      if (wantsJson(req)) return res.status(404).json({ ok: false, error: 'Pedido no encontrado' });
      flash(req, 'error', 'Pedido no encontrado', 'El pedido no existe.'); return res.redirect('/admin/orders');
    }
    const from = cur.rows[0].status;
    if (!VALID[from] || !VALID[from].includes(status)) {
      const msg = `Transición inválida: un pedido ${LABEL[from] || from} no puede pasar a ${LABEL[status] || status}.`;
      if (wantsJson(req)) return res.status(409).json({ ok: false, error: msg });
      popup(res, 'error', 'Cambio de estado no permitido', msg);
      return render(res, 'orders', await loadOrders(1), 409);
    }
    const col = status === 'Shipped' ? ', shipped_at=NOW()' : status === 'Delivered' ? ', delivered_at=NOW()' : '';
    await query(`UPDATE orders SET status=$1${col} WHERE id=$2`, [status, orderId]);
    if (wantsJson(req)) return res.json({ ok: true, status });
    flash(req, 'success', 'Estado actualizado', `El pedido ahora está ${LABEL[status]}.`);
    res.redirect('/admin/orders');
  } catch (e) { next(e); }
};

exports.users = async (req, res, next) => {
  try {
    const page = pageOf(req);
    const total = (await query('SELECT COUNT(*)::int AS n FROM users')).rows[0].n;
    const r = await query(`SELECT u.*, (SELECT COUNT(*)::int FROM orders WHERE user_id=u.id) AS orders FROM users u ORDER BY u.created_at DESC LIMIT $1 OFFSET $2`, [PAGE, (page - 1) * PAGE]);
    render(res, 'users', { title: 'Usuarios', users: r.rows, pager: pager(page, total, '/admin/users') });
  } catch (e) { next(e); }
};
exports.deleteUser = async (req, res, next) => {
  try {
    const id = parseInt(req.params.id);
    const t = (await query('SELECT role FROM users WHERE id=$1', [id])).rows[0];
    const hasOrders = await query('SELECT 1 FROM orders WHERE user_id=$1 LIMIT 1', [id]);
    if (!t || t.role === 'admin' || id === req.session.user.id) flash(req, 'error', 'Acción no permitida', 'No se puede eliminar esta cuenta.');
    else if (hasOrders.rowCount) flash(req, 'warning', 'Usuario con pedidos', 'El usuario tiene pedidos; no puede eliminarse.');
    else { await query('DELETE FROM users WHERE id=$1', [id]); flash(req, 'success', 'Usuario eliminado', 'La cuenta se eliminó correctamente.'); }
    res.redirect('/admin/users');
  } catch (e) { next(e); }
};
