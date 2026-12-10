const r = require('express').Router();
const c = require('../controllers/shopController');
r.get('/', c.home);
r.get('/category', c.catalog);
r.get('/product/:id', c.product);
r.get('/contact', c.contactForm);
r.post('/contact', c.contact);
r.post('/newsletter', c.newsletter);
module.exports = r;
