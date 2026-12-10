// Uso: npm run mfa:reset -- correo@dominio.com   (desactiva la MFA de una cuenta, p. ej. si se perdió el autenticador)
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { pool } = require('../src/config/db');
const email = (process.argv[2] || '').toLowerCase();
if (!email) { console.error('Indica el correo: npm run mfa:reset -- admin@plantshop.com'); process.exit(1); }
pool.query(`UPDATE users SET mfa_enabled=FALSE, mfa_secret=NULL, mfa_last_step=0, mfa_backup_hashes=NULL WHERE email=$1`, [email])
  .then((r) => { console.log(r.rowCount ? `MFA desactivada para ${email}` : 'No existe ese correo'); return pool.end(); })
  .catch((e) => { console.error(e.message); process.exit(1); });
