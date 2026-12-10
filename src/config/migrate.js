// Migración idempotente a v1.0.1: columnas MFA en users (la tabla "session" la crea connect-pg-simple).
const { query } = require('./db');
module.exports = async () => {
  await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_secret TEXT');
  await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE');
  await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_last_step BIGINT NOT NULL DEFAULT 0');
  await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_backup_hashes TEXT');
};
