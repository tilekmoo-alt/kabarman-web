// Sign in: Google, Apple, and Telegram, which also confirms the phone number
const crypto = require('crypto')
const router = require('express').Router()
const rateLimit = require('express-rate-limit')
const pool = require('../db/pool')
const { optionalUser } = require('../middleware/authUser')
const { verifyIdToken } = require('../utils/idToken')
const { exchangeCode } = require('../utils/appleTokens')
const { signToken, publicUser, transaction, socialLogin, telegramLogin } = require('../utils/accounts')

const MAX_ATTEMPTS = 5
const BLOCKED = { error: 'Аккаунт заблокирован за нарушение правил.' }

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res)
  } catch (err) {
    console.error('[auth]', err)
    res.status(500).json({ error: 'Не получилось войти. Попробуйте ещё раз.' })
  }
}

// Many people share one address in mobile networks, so the limit is loose. Codes have their own attempt limit
router.use(rateLimit({
  windowMs: 15 * 60 * 1000, max: 200, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Слишком много попыток. Попробуйте через 15 минут.' },
}))

const session = (res, user) => user.blocked_at
  ? res.status(403).json(BLOCKED)
  : res.json({ token: signToken(user), user: publicUser(user) })

router.post('/google', handle(async (req, res) => {
  const p = await verifyIdToken('google', req.body.id_token)
  if (!p) return res.status(401).json({ error: 'Google не подтвердил вход. Попробуйте ещё раз.' })
  session(res, await socialLogin('google_id', {
    sub: p.sub, email: p.email_verified ? p.email : null, name: p.name, avatar: p.picture,
  }))
}))

router.post('/apple', handle(async (req, res) => {
  const p = await verifyIdToken('apple', req.body.identity_token)
  if (!p) return res.status(401).json({ error: 'Apple не подтвердил вход. Попробуйте ещё раз.' })
  // Apple gives the name to the app only, and only on the first sign in
  const user = await socialLogin('apple_id', {
    sub: p.sub, email: String(p.email_verified) === 'true' ? p.email : null, name: req.body.name,
  })
  session(res, user)
  // Kept only to cancel the sign in when the account is deleted. Never holds up the person signing in
  if (req.body.authorization_code) {
    exchangeCode(String(req.body.authorization_code))
      .then(token => token && pool.query('UPDATE users SET apple_refresh_token = $2 WHERE id = $1', [user.id, token]))
      .catch(e => console.error('[auth] apple', e.message))
  }
}))

// ── Telegram ──────────────────────────────────────────────
// 1. The app gets a link to the bot. 2. The bot asks for the number and sends a code. 3. The code is typed in the app.
// The code protects from a stranger sending someone their own login link.
let botName = null
async function botUsername() {
  if (process.env.BOT_USERNAME) return process.env.BOT_USERNAME
  if (!botName) {
    const res = await fetch(`https://api.telegram.org/bot${process.env.BOT_TOKEN}/getMe`, { signal: AbortSignal.timeout(10000) })
    const data = await res.json()
    if (!data.ok) throw new Error('Telegram getMe failed')
    botName = data.result.username
  }
  return botName
}

router.post('/telegram/start', optionalUser, handle(async (req, res) => {
  const bot = await botUsername()
  const id = crypto.randomBytes(18).toString('base64url')
  await pool.query(`DELETE FROM auth_codes WHERE created_at < NOW() - INTERVAL '1 day'`)
  await pool.query(`INSERT INTO auth_codes (id, user_id, expires_at) VALUES ($1, $2, NOW() + INTERVAL '15 minutes')`, [id, req.user?.id || null])
  res.json({ request_id: id, url: `https://t.me/${bot}?start=login_${id}` })
}))

const codeHash = (id, code) => crypto.createHash('sha256').update(`${id}:${code}`).digest('hex')

router.post('/telegram/verify', optionalUser, handle(async (req, res) => {
  const id = String(req.body.request_id || '')
  const code = String(req.body.code || '').replace(/\D/g, '')
  const fail = (status, error) => ({ status, body: { error } })

  const result = await transaction(async (db) => {
    const row = (await db.query('SELECT *, expires_at < NOW() AS expired FROM auth_codes WHERE id = $1 FOR UPDATE', [id])).rows[0]
    if (!row || row.used_at || row.expired || row.attempts >= MAX_ATTEMPTS) {
      return fail(400, 'Код больше не действует. Откройте Telegram ещё раз.')
    }
    // A number is attached only to the account that asked for it
    if (row.user_id && row.user_id !== req.user?.id) return fail(401, 'Войдите в аккаунт')
    if (!row.code_hash) return fail(400, 'Сначала нажмите «Поделиться номером» в Telegram.')
    if (codeHash(id, code) !== row.code_hash) {
      await db.query('UPDATE auth_codes SET attempts = attempts + 1 WHERE id = $1', [id])
      return fail(400, 'Неверный код')
    }
    await db.query('UPDATE auth_codes SET used_at = NOW(), code_hash = NULL WHERE id = $1', [id])
    const { user, blocked } = await telegramLogin(db, { tgId: row.tg_id, phone: row.phone, name: row.name, currentId: row.user_id })
    if (blocked) return { status: 403, body: BLOCKED }
    return { user }
  })
  if (!result.user) return res.status(result.status).json(result.body)
  session(res, result.user)
}))

module.exports = router
