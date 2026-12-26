const jwt = require('jsonwebtoken')
const pool = require('../db/pool')
const { phoneSql } = require('./phone')

const cleanName = (name) => String(name || '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 100) || null

const signToken = (user) => jwt.sign({ uid: user.id }, process.env.JWT_SECRET, { expiresIn: '180d' })

const publicUser = (u) => ({
  id: u.id, name: u.name, email: u.email, avatar: u.avatar_url, phone: u.phone,
  google: !!u.google_id, apple: !!u.apple_id, telegram: !!u.tg_id,
})

async function transaction(fn) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await fn(client)
    await client.query('COMMIT')
    return result
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {})
    throw e
  } finally {
    client.release()
  }
}

// Listings posted without an account, with the number this user has confirmed, become theirs
const claimListings = (db, user) => user.phone
  ? db.query(`UPDATE listings SET user_id = $1 WHERE user_id IS NULL AND ${phoneSql('contact_phone')} = $2`, [user.id, user.phone])
  : null

const one = async (db, sql, params) => (await db.query(sql, params)).rows[0]

// Sign in with Google or Apple. column: 'google_id' | 'apple_id'
function socialLogin(column, { sub, email, name, avatar }) {
  return transaction(async (db) => {
    let user = await one(db, `SELECT * FROM users WHERE ${column} = $1`, [sub])
    if (!user && email) {
      // The provider has confirmed this address, so it is the same person
      user = await one(db, `UPDATE users SET ${column} = $1 WHERE email = $2 AND ${column} IS NULL RETURNING *`, [sub, email])
    }
    if (!user) {
      user = await one(db, `INSERT INTO users (${column}, email, name, avatar_url) VALUES ($1, $2, $3, $4)
        ON CONFLICT DO NOTHING RETURNING *`, [sub, email, cleanName(name), avatar || null])
        // Two taps at once: the other request has just created it
        || await one(db, `SELECT * FROM users WHERE ${column} = $1`, [sub])
        // The address already belongs to an account with another ${column}: keep them separate
        || await one(db, `INSERT INTO users (${column}, name, avatar_url) VALUES ($1, $2, $3) RETURNING *`, [sub, cleanName(name), avatar || null])
    }
    return one(db, 'UPDATE users SET last_login_at = NOW(), name = COALESCE(name, $2) WHERE id = $1 RETURNING *', [user.id, cleanName(name)])
  })
}

// The person has proved that they own this Telegram account and phone number.
// currentId is set when someone signed in with Google or Apple is confirming their number.
async function telegramLogin(db, { tgId, phone, name, currentId }) {
  const byTg = await one(db, 'SELECT * FROM users WHERE tg_id = $1 FOR UPDATE', [tgId])
  const byPhone = await one(db, 'SELECT * FROM users WHERE phone = $1 FOR UPDATE', [phone])
  let target = currentId ? await one(db, 'SELECT * FROM users WHERE id = $1 FOR UPDATE', [currentId]) : byTg
  if ([byTg, byPhone, target].some(u => u?.blocked_at)) return { blocked: true }
  if (!target) target = await one(db, 'INSERT INTO users (name) VALUES ($1) RETURNING *', [cleanName(name)])

  if (byTg && byTg.id !== target.id) {
    // Two accounts of one person: move everything into the current one
    await db.query('UPDATE listings SET user_id = $1 WHERE user_id = $2', [target.id, byTg.id])
    await db.query('DELETE FROM users WHERE id = $1', [byTg.id])
    target = await one(db, `UPDATE users SET google_id = COALESCE(google_id, $2), apple_id = COALESCE(apple_id, $3),
      apple_refresh_token = COALESCE(apple_refresh_token, $5),
      email = COALESCE(email, $4) WHERE id = $1 RETURNING *`, [target.id, byTg.google_id, byTg.apple_id, byTg.email, byTg.apple_refresh_token])
  }
  if (byPhone && byPhone.id !== target.id && byPhone.id !== byTg?.id) {
    // The number has moved to another person or Telegram account: take only the number and its listings
    await db.query(`UPDATE listings SET user_id = $1 WHERE user_id = $2 AND ${phoneSql('contact_phone')} = $3`, [target.id, byPhone.id, phone])
    await db.query('UPDATE users SET phone = NULL WHERE id = $1', [byPhone.id])
  }
  const user = await one(db, `UPDATE users SET tg_id = $2, phone = $3, name = COALESCE(name, $4), last_login_at = NOW()
    WHERE id = $1 RETURNING *`, [target.id, tgId, phone, cleanName(name)])
  await claimListings(db, user)
  return { user }
}

module.exports = { signToken, publicUser, transaction, claimListings, socialLogin, telegramLogin, cleanName }
