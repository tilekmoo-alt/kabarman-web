// The personal account: profile, own listings, deleting the account
const router = require('express').Router()
const pool = require('../db/pool')
const { authUser } = require('../middleware/authUser')
const { publicUser, transaction, claimListings, cleanName } = require('../utils/accounts')
const { containsBadWords, normalizePhone } = require('../utils/moderation')
const { currentCategory } = require('../utils/categories')
const { deletePhotos } = require('../utils/r2')
const { revokeToken } = require('../utils/appleTokens')

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res)
  } catch (err) {
    console.error('[me]', err)
    res.status(500).json({ error: 'Ошибка сервера' })
  }
}

const toId = (value) => {
  const id = Number(value)
  return Number.isInteger(id) && id > 0 && id <= 2147483647 ? id : null
}

const isBanned = async (...phones) => (await pool.query('SELECT 1 FROM banned_phones WHERE phone = ANY($1)',
  [phones.map(normalizePhone).filter(p => p.length === 9)])).rows.length > 0
const BANNED = { error: 'Публикация с этого номера заблокирована за нарушение правил.' }

// active | expired | sold (taken down by the owner) | blocked (hidden by a moderator)
const STATUS = `CASE WHEN l.is_active AND (l.expires_at IS NULL OR l.expires_at > NOW()) THEN 'active'
  WHEN l.is_active THEN 'expired' WHEN l.hidden_by = 'owner' THEN 'sold' ELSE 'blocked' END`

router.use(authUser)

router.get('/', (req, res) => res.json(publicUser(req.user)))

router.patch('/', handle(async (req, res) => {
  const name = cleanName(req.body.name)
  if (!name) return res.status(400).json({ error: 'Введите имя' })
  if (containsBadWords(name)) return res.status(400).json({ error: 'Имя содержит недопустимые слова' })
  const result = await pool.query('UPDATE users SET name = $2 WHERE id = $1 RETURNING *', [req.user.id, name])
  res.json(publicUser(result.rows[0]))
}))

// Deletes the account with all its listings and photos, for good
router.delete('/', handle(async (req, res) => {
  const photos = await transaction(async (db) => {
    await claimListings(db, req.user)
    const listings = (await db.query('SELECT id, photos FROM listings WHERE user_id = $1', [req.user.id])).rows
    const ids = listings.map(l => l.id)
    await db.query('DELETE FROM listing_views WHERE listing_id = ANY($1)', [ids])
    await db.query('DELETE FROM listing_contacts WHERE listing_id = ANY($1)', [ids])
    await db.query(`DELETE FROM reports WHERE target_id = ANY($1) AND type <> 'provider'`, [ids])
    await db.query('DELETE FROM listings WHERE user_id = $1', [req.user.id])
    await db.query('DELETE FROM auth_codes WHERE user_id = $1 OR tg_id = $2', [req.user.id, req.user.tg_id])
    await db.query('UPDATE ai_usage SET user_id = NULL WHERE user_id = $1', [req.user.id])
    await db.query('DELETE FROM users WHERE id = $1', [req.user.id])
    // A photo may be shown in someone else's listing too, keep those
    const urls = listings.flatMap(l => l.photos || [])
    const used = (await db.query('SELECT DISTINCT UNNEST(photos) AS url FROM listings WHERE photos && $1::text[]', [urls])).rows.map(r => r.url)
    return urls.filter(u => !used.includes(u))
  })
  if (req.user.apple_refresh_token) revokeToken(req.user.apple_refresh_token).catch(e => console.error('[me] apple', e.message))
  deletePhotos(photos).catch(e => console.error('[me] photos', e.message))
  res.json({ ok: true })
}))

// ── Own listings ──────────────────────────────────────────
router.get('/listings', handle(async (req, res) => {
  // Someone may have posted from an old version of the app, without signing in
  await claimListings(pool, req.user)
  const result = await pool.query(`
    SELECT l.*, ${STATUS} AS status, o.name AS oblast_name, d.name AS district_name,
           (SELECT COALESCE(SUM(count), 0)::int FROM listing_views v WHERE v.listing_id = l.id) AS views,
           (SELECT COALESCE(SUM(count), 0)::int FROM listing_contacts c WHERE c.listing_id = l.id) AS contacts
    FROM listings l
    LEFT JOIN oblasts o ON o.id = l.oblast_id
    LEFT JOIN districts d ON d.id = l.district_id
    WHERE l.user_id = $1 AND l.hidden_by IS DISTINCT FROM 'deleted'
    ORDER BY l.created_at DESC, l.id DESC`, [req.user.id])
  res.json(result.rows)
}))

router.patch('/listings/:id', handle(async (req, res) => {
  const b = req.body
  const text = (v, max) => String(v ?? '').trim().slice(0, max) || null
  const title = text(b.title, 200)
  const category = text(b.category, 100)
  const phone = text(b.contact_phone, 20)
  const phone2 = text(b.contact_phone2, 20)
  const description = text(b.description, 5000)
  const name = text(b.contact_name, 100)
  if (!title || !category || !phone) return res.status(400).json({ error: 'Заполните обязательные поля' })
  const price = b.price === '' || b.price == null ? null : Number(b.price)
  if (price !== null && (!Number.isInteger(price) || price < 0 || price > 2147483647)) {
    return res.status(400).json({ error: 'Проверьте цену' })
  }
  if (containsBadWords(title, description, name)) {
    return res.status(400).json({ error: 'Объявление содержит недопустимые слова. Исправьте текст.' })
  }
  if (await isBanned(phone, phone2)) return res.status(403).json(BANNED)
  const photos = (Array.isArray(b.photos) ? b.photos : []).filter(u => typeof u === 'string' && u.startsWith('https://')).slice(0, 5)

  const result = await pool.query(`
    UPDATE listings l SET title = $3, description = $4, category = $5, price = $6, is_negotiable = $7, currency = $8,
      contact_name = $9, contact_phone = $10, contact_phone2 = $11, photos = $12, oblast_id = $13, district_id = $14, tg_username = $15
    WHERE l.id = $1 AND l.user_id = $2 AND l.hidden_by IS DISTINCT FROM 'deleted'
    RETURNING *, ${STATUS} AS status`,
    [toId(req.params.id), req.user.id, title, description, currentCategory(category), price, b.is_negotiable === true,
      b.currency === 'USD' ? 'USD' : 'KGS', name, phone, phone2, photos, toId(b.oblast_id), toId(b.district_id), text(b.tg_username, 64)])
  if (!result.rows.length) return res.status(404).json({ error: 'Не найдено' })
  res.json(result.rows[0])
}))

const ACTIONS = {
  sold: { set: `is_active = false, hidden_by = 'owner'`, when: 'l.is_active' },
  // Only what the owner took down: a listing hidden by a moderator stays hidden
  restore: {
    set: `is_active = true, hidden_by = NULL,
      expires_at = CASE WHEN l.expires_at <= NOW() THEN NOW() + INTERVAL '30 days' ELSE l.expires_at END`,
    when: `NOT l.is_active AND l.hidden_by = 'owner'`,
  },
  extend: { set: `expires_at = NOW() + INTERVAL '30 days'`, when: 'l.is_active' },
  delete: { set: `is_active = false, hidden_by = 'deleted'`, when: `l.hidden_by IS DISTINCT FROM 'deleted'` },
}

router.post('/listings/:id/:action', handle(async (req, res) => {
  const action = Object.hasOwn(ACTIONS, req.params.action) && ACTIONS[req.params.action]
  if (!action) return res.status(404).json({ error: 'Не найдено' })
  const id = toId(req.params.id)
  if (['restore', 'extend'].includes(req.params.action)) {
    const l = (await pool.query('SELECT contact_phone, contact_phone2 FROM listings WHERE id = $1 AND user_id = $2', [id, req.user.id])).rows[0]
    if (l && await isBanned(l.contact_phone, l.contact_phone2)) return res.status(403).json(BANNED)
  }
  const result = await pool.query(`UPDATE listings l SET ${action.set}
    WHERE l.id = $1 AND l.user_id = $2 AND ${action.when} RETURNING *, ${STATUS} AS status`, [id, req.user.id])
  if (!result.rows.length) return res.status(404).json({ error: 'Не найдено' })
  res.json(result.rows[0])
}))

module.exports = router
