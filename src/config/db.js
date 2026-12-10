const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });
const { Pool } = require('pg');

const config = process.env.DATABASE_URL
  ? { connectionString: process.env.DATABASE_URL }
  : {
      host: process.env.PG_HOST || 'localhost',
      port: Number(process.env.PG_PORT) || 5432,
      user: process.env.PG_USER || 'postgres',
      password: String(process.env.PG_PASSWORD || ''),
      database: process.env.PG_DATABASE || 'plantshop_db'
    };

const pool = new Pool({ ...config, max: Number(process.env.PG_POOL_MAX) || 25, idleTimeoutMillis: 30000, connectionTimeoutMillis: 5000 });
pool.on('error', (e) => console.error('Error inesperado en el pool:', e));
module.exports = { pool, query: (text, params) => pool.query(text, params) };