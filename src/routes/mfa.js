const r = require('express').Router();
const c = require('../controllers/mfaController');
r.get('/setup', c.setupForm);
r.post('/setup', c.mfaLimiter.check, c.setupConfirm);
r.get('/verify', (req, res, next) => (req.session.pendingMfa ? next() : res.redirect('/login')), c.verifyForm);
r.post('/verify', c.mfaLimiter.check, c.verify);
module.exports = r;
