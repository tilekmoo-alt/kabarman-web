const jwt = require('jsonwebtoken')
const pool = require('../db/pool')

// The account is read on every request, so blocking or deleting it works at once
async function findUser(req) {
  const [scheme, token] = (req.headers.authorization || '').split(' ')
  if (scheme !== 'Bearer' || !token) return null
  let uid
  try {
    uid = jwt.verify(token, process.env.JWT_SECRET).uid
  } catch {
    return null
  }
  if (!uid) return null
  return (await pool.query('SELECT * FROM users WHERE id = $1', [uid])).rows[0] || null
}

const check = (required) => async (req, res, next) => {
  try {
    req.user = await findUser(req)
  } catch (e) {
    console.error('[auth]', e)
    return res.status(500).json({ error: 'Ошибка сервера' })
  }
  if (req.user?.blocked_at) return res.status(403).json({ error: 'Аккаунт заблокирован за нарушение правил.' })
  if (required && !req.user) return res.status(401).json({ error: 'Войдите в аккаунт' })
  // The app thinks it is signed in but the account or the session is gone: say so, do not post without an owner
  if (!req.user && jwt.decode((req.headers.authorization || '').split(' ')[1] || '')?.uid) {
    return res.status(401).json({ error: 'Вход устарел. Войдите ещё раз.' })
  }
  next()
}

module.exports = { authUser: check(true), optionalUser: check(false) }
