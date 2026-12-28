const { Pool } = require('pg')

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false
})

// Without this a restart of the database stops the whole server
pool.on('error', e => console.error('[db]', e.message))

module.exports = pool
