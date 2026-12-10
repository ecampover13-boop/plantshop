const r = require('express').Router();
const c = require('../controllers/orderController');
const { requireLogin } = require('../middlewares/auth');
// requireLogin se aplica por ruta (antes se aplicaba a todo "/", lo que enviaba a /login incluso rutas inexistentes o /admin)
r.get('/checkout', requireLogin, c.checkoutForm);
r.post('/checkout', requireLogin, c.placeOrder);
r.get('/confirmation/:id', requireLogin, c.confirmation);
r.get('/allorders', requireLogin, c.allOrders);
r.get('/tracking', requireLogin, c.tracking);
module.exports = r;
