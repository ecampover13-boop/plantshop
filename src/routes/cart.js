const r = require('express').Router();
const c = require('../controllers/cartController');
const { requireLogin } = require('../middlewares/auth');
r.use(requireLogin);
r.get('/', c.view);
r.post('/add', c.add);
r.post('/update', c.update);
r.post('/remove', c.remove);
module.exports = r;
