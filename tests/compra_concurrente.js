// SC-06: prueba de compra concurrente directamente en la base de datos (CP-29 y CP-30)
// Uso: node tests/compra_concurrente.js [id_producto]
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const { pool } = require('../src/config/db');
 
// Simula una compra: bloquea el producto y descuenta solo si alcanza (igual que la tienda)
async function comprar(id, cantidad) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query('SELECT stock FROM products WHERE id=$1 FOR UPDATE', [id]);
    await new Promise((r) => setTimeout(r, 300));          // tiempo de proceso de la compra
    const upd = await c.query('UPDATE products SET stock=stock-$1 WHERE id=$2 AND stock >= $1', [cantidad, id]);
    if (upd.rowCount === 0) { await c.query('ROLLBACK'); return 'RECHAZADA (stock insuficiente)'; }
    await c.query('COMMIT');
    return 'APROBADA';
  } catch (e) {
    await c.query('ROLLBACK');
    return 'ERROR: ' + e.message;
  } finally { c.release(); }
}
 
const stock = async (id) => (await pool.query('SELECT stock FROM products WHERE id=$1', [id])).rows[0].stock;
 
(async () => {
  const id = parseInt(process.argv[2] || '1', 10);
  const p = (await pool.query('SELECT name, stock FROM products WHERE id=$1', [id])).rows[0];
  if (!p) { console.log('No existe el producto', id); return pool.end(); }
  console.log(`Producto ${id} (${p.name}), stock original: ${p.stock}\n`);
  try {
    // CP-29: dos compras simultáneas de la última unidad
    await pool.query('UPDATE products SET stock=1 WHERE id=$1', [id]);
    const [a, b] = await Promise.all([comprar(id, 1), comprar(id, 1)]);
    const final29 = await stock(id);
    const ok29 = [a, b].filter((x) => x === 'APROBADA').length === 1 && final29 === 0;
    console.log(`CP-29  compra A: ${a} | compra B: ${b} | stock final: ${final29}  =>  ${ok29 ? 'CUMPLE' : 'NO CUMPLE'}`);
 
    // CP-30: compra sin stock y protección CHECK de la base
    const c30 = await comprar(id, 5);
    let check;
    try { await pool.query('UPDATE products SET stock=-1 WHERE id=$1', [id]); check = 'la base ACEPTÓ stock negativo'; }
    catch (e) { check = e.code === '23514' ? 'la base rechazó stock negativo (CHECK)' : 'error: ' + e.message; }
    const ok30 = c30.startsWith('RECHAZADA') && check.includes('rechazó');
    console.log(`CP-30  compra de 5 sin stock: ${c30} | ${check}  =>  ${ok30 ? 'CUMPLE' : 'NO CUMPLE'}`);
  } finally {
    await pool.query('UPDATE products SET stock=$1 WHERE id=$2', [p.stock, id]);
    console.log(`\nStock restaurado a ${p.stock}`);
    await pool.end();
  }
})();
