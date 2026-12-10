// H-08: un único cálculo monetario (en centavos) usado por la vista del carrito y por el checkout.
const TAX = parseFloat(process.env.TAX_RATE || '0.15');
const toCents = (n) => Math.round(Number(n) * 100);
function calcTotals(items) {
  const sub = items.reduce((s, i) => s + toCents(i.price) * Number(i.quantity), 0);
  const tax = Math.round(sub * TAX);
  return { subtotal: sub / 100, tax: tax / 100, total: (sub + tax) / 100 };
}
module.exports = { calcTotals, TAX };
