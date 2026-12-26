// Tables and columns for user accounts. Runs at every start, safe to repeat.
module.exports = async function migrateAccounts(pool) {
  const steps = [
    `CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY, google_id VARCHAR(255) UNIQUE, email VARCHAR(255) UNIQUE,
      name VARCHAR(255), avatar_url TEXT, created_at TIMESTAMP DEFAULT NOW())`,
    `ALTER TABLE listings ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id)`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS apple_id TEXT`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS apple_refresh_token TEXT`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS tg_id BIGINT`,
    // Full digits, set only after the owner has confirmed the number in Telegram
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS phone TEXT`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS blocked_at TIMESTAMPTZ`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ`,
    `CREATE UNIQUE INDEX IF NOT EXISTS users_apple_id ON users (apple_id)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS users_tg_id ON users (tg_id)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS users_phone ON users (phone)`,
    `CREATE INDEX IF NOT EXISTS listings_user_id ON listings (user_id)`,
    // Who took the listing down: 'owner' (can bring it back), 'deleted' (by the owner, for good), 'admin'
    `ALTER TABLE listings ADD COLUMN IF NOT EXISTS hidden_by TEXT`,
    // One row per login through Telegram. The bot fills in tg_id, phone, name and code_hash
    `CREATE TABLE IF NOT EXISTS auth_codes (
      id TEXT PRIMARY KEY, user_id INTEGER, tg_id BIGINT, phone TEXT, name TEXT, code_hash TEXT,
      attempts INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ NOT NULL, used_at TIMESTAMPTZ)`,
  ]
  for (const sql of steps) {
    try {
      await pool.query(sql)
    } catch (e) {
      console.error('Accounts migration error:', e.message)
    }
  }
}
