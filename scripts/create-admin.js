require('dotenv').config();
const bcrypt = require('bcryptjs');
const { pool } = require('../src/config/db');
(async () => {
  const hash = await bcrypt.hash('Admin123!', 12);
  await pool.query(
    `INSERT INTO users (first_name,last_name,email,password_hash,role)
     VALUES ('Admin','PlantShop','admin@plantshop.com',$1,'admin')
     ON CONFLICT (email) DO UPDATE SET password_hash=$1, role='admin'`, [hash]);
  console.log('Admin listo: admin@plantshop.com / Admin123!');
  await pool.end();
})().catch(e => { console.error(e); process.exit(1); });
