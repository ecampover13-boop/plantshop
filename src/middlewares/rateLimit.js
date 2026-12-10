// H-03: límite de intentos fallidos por IP en una ventana de tiempo (sin dependencias).
function createLimiter({ windowMs = 60000, max = 5, onBlock }) {
  const hits = new Map();
  const keyOf = (req) => req.ip || (req.socket && req.socket.remoteAddress) || 'unknown';
  const entry = (k) => { const now = Date.now(); let e = hits.get(k); if (!e || e.reset <= now) { e = { count: 0, reset: now + windowMs }; hits.set(k, e); } return e; };
  setInterval(() => { const now = Date.now(); for (const [k, e] of hits) if (e.reset <= now) hits.delete(k); }, windowMs).unref();
  return {
    // Bloquea (HTTP 429) cuando ya hubo `max` intentos fallidos dentro de la ventana.
    check(req, res, next) {
      const e = entry(keyOf(req));
      if (e.count >= max) {
        const secs = Math.max(1, Math.ceil((e.reset - Date.now()) / 1000));
        res.set('Retry-After', String(secs));
        return onBlock(req, res, secs);
      }
      next();
    },
    fail(req) { entry(keyOf(req)).count++; },
    reset(req) { hits.delete(keyOf(req)); }
  };
}
module.exports = { createLimiter };
