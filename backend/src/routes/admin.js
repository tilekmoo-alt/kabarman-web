// Admin panel API: kabarman.kg/admin. Everything except /login needs an admin token.
const crypto = require('crypto')
const router = require('express').Router()
const jwt = require('jsonwebtoken')
const rateLimit = require('express-rate-limit')
const pool = require('../db/pool')
const { authAdmin } = require('../middleware/auth')
const { buildSearch } = require('../utils/search')
const sqlLower = require('../utils/sqlLower')
const { normalizePhone } = require('../utils/moderation')
const ai = require('../utils/ai')

const PAGE_SIZE = 30
const PHONE9 = (column) => `RIGHT(REGEXP_REPLACE(${column}, '\\D', '', 'g'), 9)`
// Days are counted in Kyrgyzstan time, the database works in UTC
const LOCAL_DAY = (expr) => `(${expr}::timestamptz AT TIME ZONE 'Asia/Bishkek')::date`
const TODAY = LOCAL_DAY('NOW()')
const LIVE = 'l.is_active = true AND (l.expires_at IS NULL OR l.expires_at > NOW())'

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res)
  } catch (err) {
    console.error('[admin]', err)
    res.status(500).json({ error: 'Ошибка сервера' })
  }
}

const toId = (value) => {
  const id = Number(value)
  return Number.isInteger(id) && id > 0 && id <= 2147483647 ? id : null
}

const logAction = (req, action, target, details) =>
  pool.query('INSERT INTO admin_log (username, action, target, details) VALUES ($1, $2, $3, $4)',
    [req.admin.username, action, target ? String(target) : null, details ? String(details).slice(0, 500) : null])

// ── Login ─────────────────────────────────────────────────
// Everyone has their own password: ADMIN_*, OWNER_* and MANAGER_* in Railway variables. All have full access
function accounts() {
  const e = process.env
  return [
    [e.ADMIN_USERNAME, e.ADMIN_PASSWORD],
    [e.OWNER_USERNAME, e.OWNER_PASSWORD],
    [e.MANAGER_USERNAME, e.MANAGER_PASSWORD],
  ]
    .filter(([username, password]) => username && password)
}

const hash = (s) => crypto.createHash('sha256').update(String(s)).digest()
const same = (a, b) => crypto.timingSafeEqual(hash(a), hash(b))

const loginLimit = rateLimit({
  windowMs: 15 * 60 * 1000, max: 10, standardHeaders: true, legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { error: 'Слишком много попыток. Попробуйте через 15 минут.' },
})

router.post('/login', loginLimit, handle(async (req, res) => {
  const username = String(req.body.username || '').trim()
  const password = String(req.body.password || '')
  const account = accounts().find(([u, p]) => same(u, username) && same(p, password))
  if (!account) return res.status(401).json({ error: 'Неверный логин или пароль' })
  const token = jwt.sign({ role: 'admin', username: account[0] }, process.env.JWT_SECRET, { expiresIn: '7d' })
  res.json({ token, username: account[0] })
}))

router.use(authAdmin)

// ── Statistics ────────────────────────────────────────────
router.get('/stats', handle(async (req, res) => {
  const rows = (sql) => pool.query(sql).then(r => r.rows)
  const [totals, daily, categories, oblasts, districts, clicks, views, topViews, searches, notFound, contacts, topContacts] = await Promise.all([
    rows(`
      SELECT COUNT(*) FILTER (WHERE ${LIVE})::int AS active,
             COUNT(*)::int AS total,
             COUNT(DISTINCT ${PHONE9('l.contact_phone')}) FILTER (WHERE ${LIVE})::int AS sellers,
             COUNT(*) FILTER (WHERE ${LOCAL_DAY('l.created_at')} = ${TODAY})::int AS today,
             COUNT(*) FILTER (WHERE ${LOCAL_DAY('l.created_at')} = ${TODAY} - 1)::int AS yesterday,
             COUNT(*) FILTER (WHERE ${LOCAL_DAY('l.created_at')} > ${TODAY} - 7)::int AS week,
             COUNT(*) FILTER (WHERE ${LOCAL_DAY('l.created_at')} > ${TODAY} - 30)::int AS month,
             (SELECT COUNT(*)::int FROM users) AS users,
             (SELECT COUNT(*)::int FROM users WHERE ${LOCAL_DAY('created_at')} = ${TODAY}) AS users_today,
             (SELECT COUNT(*)::int FROM banned_phones) AS banned,
             (SELECT COUNT(*)::int FROM reports r LEFT JOIN listings t ON t.id = r.target_id AND r.type <> 'provider'
               WHERE r.resolved_at IS NULL AND (r.type = 'provider' OR t.is_active)) AS reports
      FROM listings l`),
    rows(`
      SELECT TO_CHAR(d, 'YYYY-MM-DD') AS day, COUNT(l.id)::int AS count
      FROM GENERATE_SERIES((${TODAY} - 29)::timestamp, ${TODAY}::timestamp, '1 day') d
      LEFT JOIN listings l ON ${LOCAL_DAY('l.created_at')} = d::date
      GROUP BY d ORDER BY d`),
    rows(`SELECT l.category AS name, COUNT(*)::int AS count FROM listings l WHERE ${LIVE} GROUP BY 1 ORDER BY 2 DESC, 1`),
    rows(`SELECT COALESCE(o.name, 'Не указана') AS name, COUNT(*)::int AS count
          FROM listings l LEFT JOIN oblasts o ON o.id = l.oblast_id WHERE ${LIVE} GROUP BY 1 ORDER BY 2 DESC, 1`),
    rows(`SELECT d.name, COUNT(*)::int AS count
          FROM listings l JOIN districts d ON d.id = l.district_id WHERE ${LIVE} GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 10`),
    rows(`SELECT COALESCE(src, 'без метки') AS src,
                 COUNT(*) FILTER (WHERE platform = 'android')::int AS android,
                 COUNT(*) FILTER (WHERE platform = 'ios')::int AS ios,
                 COUNT(*) FILTER (WHERE platform NOT IN ('android', 'ios') OR platform IS NULL)::int AS other,
                 COUNT(*)::int AS count
          FROM app_link_clicks WHERE created_at > NOW() - INTERVAL '30 days' GROUP BY 1 ORDER BY 5 DESC LIMIT 10`),
    rows(`SELECT COALESCE(SUM(count) FILTER (WHERE day = ${TODAY}), 0)::int AS today,
                 COALESCE(SUM(count) FILTER (WHERE day > ${TODAY} - 7), 0)::int AS week,
                 COALESCE(SUM(count), 0)::int AS month,
                 (SELECT TO_CHAR(MIN(day), 'YYYY-MM-DD') FROM listing_views) AS since
          FROM listing_views WHERE day > ${TODAY} - 30`),
    rows(`SELECT l.id, l.title, l.category, SUM(v.count)::int AS count
          FROM listing_views v JOIN listings l ON l.id = v.listing_id
          WHERE v.day > ${TODAY} - 30 GROUP BY l.id ORDER BY 4 DESC LIMIT 10`),
    rows(`SELECT q AS name, COUNT(*)::int AS count FROM search_log
          WHERE created_at > NOW() - INTERVAL '30 days' GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 15`),
    rows(`SELECT q AS name, COUNT(*)::int AS count FROM search_log
          WHERE created_at > NOW() - INTERVAL '30 days' AND found = 0 GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 15`),
    rows(`SELECT COALESCE(SUM(count) FILTER (WHERE day = ${TODAY}), 0)::int AS today,
                 COALESCE(SUM(count), 0)::int AS month,
                 COALESCE(SUM(count) FILTER (WHERE kind = 'call'), 0)::int AS call,
                 COALESCE(SUM(count) FILTER (WHERE kind = 'whatsapp'), 0)::int AS whatsapp,
                 COALESCE(SUM(count) FILTER (WHERE kind = 'telegram'), 0)::int AS telegram,
                 (SELECT TO_CHAR(MIN(day), 'YYYY-MM-DD') FROM listing_contacts) AS since
          FROM listing_contacts WHERE day > ${TODAY} - 30`),
    rows(`SELECT l.id, l.title, SUM(c.count)::int AS count
          FROM listing_contacts c JOIN listings l ON l.id = c.listing_id
          WHERE c.day > ${TODAY} - 30 GROUP BY l.id ORDER BY 3 DESC, 1 DESC LIMIT 10`),
  ])
  res.json({
    ...totals[0], daily, categories, oblasts, districts, clicks,
    views: views[0], top_views: topViews, searches, not_found: notFound,
    contacts: contacts[0], top_contacts: topContacts,
  })
}))

// ── Listings ──────────────────────────────────────────────
const STATUS = {
  active: LIVE,
  expired: 'l.is_active = true AND l.expires_at <= NOW()',
  hidden: 'l.is_active = false',
  all: 'true',
}

router.get('/listings', handle(async (req, res) => {
  const { category } = req.query
  const q = String(req.query.q || '').trim()
  const page = Math.max(1, parseInt(req.query.page) || 1)
  const params = []
  const conditions = [STATUS[req.query.status] || STATUS.active]
  let order = ''

  if (category) { params.push(String(category)); conditions.push(`l.category = $${params.length}`) }
  if (/^#\d+$/.test(q)) {
    params.push(toId(q.slice(1)) || 0)
    conditions.push(`l.id = $${params.length}`)
  } else if (/^[\d\s()+-]+$/.test(q) && q.replace(/\D/g, '').length >= 4) {
    params.push(`%${q.replace(/\D/g, '').replace(/^(996|0)/, '')}%`)
    const like = `LIKE $${params.length}`
    conditions.push(`(REGEXP_REPLACE(l.contact_phone, '\\D', '', 'g') ${like}
      OR REGEXP_REPLACE(COALESCE(l.contact_phone2, ''), '\\D', '', 'g') ${like})`)
  } else if (q) {
    const search = buildSearch(q, params)
    if (search) { conditions.push(search.condition); order = `${search.rank}, ` }
  }

  const where = conditions.join(' AND ')
  const total = await pool.query(`SELECT COUNT(*)::int AS n FROM listings l WHERE ${where}`, params)
  const result = await pool.query(`
    SELECT l.*, o.name AS oblast_name, d.name AS district_name,
           (l.expires_at <= NOW()) AS is_expired,
           (SELECT COALESCE(SUM(count), 0)::int FROM listing_views v WHERE v.listing_id = l.id) AS views,
           (SELECT COALESCE(SUM(count), 0)::int FROM listing_contacts c WHERE c.listing_id = l.id) AS contacts,
           (SELECT COUNT(*)::int FROM reports r WHERE r.target_id = l.id AND r.type <> 'provider') AS reports
    FROM listings l
    LEFT JOIN oblasts o ON o.id = l.oblast_id
    LEFT JOIN districts d ON d.id = l.district_id
    WHERE ${where}
    ORDER BY ${order}COALESCE(l.bumped_at, l.created_at) DESC, l.id DESC
    LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`, params)
  res.json({ listings: result.rows, total: total.rows[0].n, page, pages: Math.ceil(total.rows[0].n / PAGE_SIZE) })
}))

router.patch('/listings/:id', handle(async (req, res) => {
  const id = toId(req.params.id)
  const b = req.body
  const text = (v, max) => String(v || '').trim().slice(0, max) || null
  const title = text(b.title, 200)
  const category = text(b.category, 100)
  const phone = text(b.contact_phone, 20)
  if (!id || !title || !category || !phone) {
    return res.status(400).json({ error: 'Название, категория и телефон обязательны' })
  }
  const price = b.price === '' || b.price == null ? null : Number(b.price)
  if (price !== null && (!Number.isInteger(price) || price < 0 || price > 2147483647)) {
    return res.status(400).json({ error: 'Цена должна быть целым числом' })
  }
  const result = await pool.query(`
    UPDATE listings SET title = $2, description = $3, category = $4, price = $5, is_negotiable = $6,
      currency = $7, contact_name = $8, contact_phone = $9, contact_phone2 = $10
    WHERE id = $1 RETURNING *`,
    [id, title, text(b.description, 5000), category, price, b.is_negotiable === true,
      b.currency === 'USD' ? 'USD' : 'KGS', text(b.contact_name, 100), phone, text(b.contact_phone2, 20)])
  if (!result.rows.length) return res.status(404).json({ error: 'Не найдено' })
  await logAction(req, 'Исправил объявление', `#${id}`, title)
  res.json(result.rows[0])
}))

const LISTING_ACTIONS = {
  hide: ['Скрыл объявление', `is_active = false, hidden_by = 'admin'`],
  // A hidden listing may have expired meanwhile: give it a new term, otherwise it stays invisible
  restore: ['Вернул объявление', `is_active = true, hidden_by = NULL,
    expires_at = CASE WHEN expires_at <= NOW() THEN NOW() + INTERVAL '30 days' ELSE expires_at END`],
  bump: ['Поднял объявление', 'bumped_at = NOW()'],
  extend: ['Продлил на 30 дней', `expires_at = NOW() + INTERVAL '30 days'`],
}

router.post('/listings/:id/:action', handle(async (req, res) => {
  const id = toId(req.params.id)
  const action = Object.hasOwn(LISTING_ACTIONS, req.params.action) && LISTING_ACTIONS[req.params.action]
  if (!id || !action) return res.status(404).json({ error: 'Не найдено' })
  // What the owner has deleted is not brought back
  const result = await pool.query(`UPDATE listings SET ${action[1]} WHERE id = $1 AND hidden_by IS DISTINCT FROM 'deleted'
    RETURNING *, (expires_at <= NOW()) AS is_expired`, [id])
  if (!result.rows.length) return res.status(404).json({ error: 'Не найдено' })
  await logAction(req, action[0], `#${id}`, result.rows[0].title)
  res.json(result.rows[0])
}))

// ── Reports ───────────────────────────────────────────────
// Reports on listings already hidden (for example, from the Telegram bot) are not shown as open
router.get('/reports', handle(async (req, res) => {
  const result = await pool.query(`
    SELECT r.id, r.type, r.target_id, r.reason, r.created_at,
           l.title, l.description, l.category, l.contact_phone, l.photos
    FROM reports r
    LEFT JOIN listings l ON l.id = r.target_id AND r.type <> 'provider'
    WHERE r.resolved_at IS NULL AND (r.type = 'provider' OR l.is_active)
    ORDER BY r.created_at DESC LIMIT 100`)
  res.json(result.rows)
}))

router.post('/reports/:id/:action', handle(async (req, res) => {
  const id = toId(req.params.id)
  const { action } = req.params
  if (!id || !['hide', 'dismiss'].includes(action)) return res.status(404).json({ error: 'Не найдено' })
  const found = await pool.query('SELECT type, target_id FROM reports WHERE id = $1', [id])
  if (!found.rows.length) return res.status(404).json({ error: 'Не найдено' })
  const { type, target_id: target } = found.rows[0]
  if (action === 'hide') {
    if (type === 'provider') return res.status(400).json({ error: 'Это жалоба не на объявление' })
    await pool.query(`UPDATE listings SET is_active = false, hidden_by = 'admin' WHERE id = $1`, [target])
    await pool.query(`UPDATE reports SET resolved_at = NOW(), resolved_by = $2
      WHERE target_id = $1 AND type <> 'provider' AND resolved_at IS NULL`, [target, req.admin.username])
  } else {
    await pool.query('UPDATE reports SET resolved_at = NOW(), resolved_by = $2 WHERE id = $1', [id, req.admin.username])
  }
  await logAction(req, action === 'hide' ? 'Скрыл по жалобе' : 'Отклонил жалобу', `#${target}`)
  res.json({ ok: true })
}))

// ── Banned phones ─────────────────────────────────────────
// Bans the number and hides its listings. Returns how many were hidden
async function banPhone(phone9, reason) {
  await pool.query(`INSERT INTO banned_phones (phone, reason) VALUES ($1, $2)
    ON CONFLICT (phone) DO UPDATE SET reason = EXCLUDED.reason`, [phone9, reason])
  const hidden = await pool.query(`UPDATE listings SET is_active = false, hidden_by = 'admin'
    WHERE is_active = true AND ${PHONE9('contact_phone')} = $1`, [phone9])
  return hidden.rowCount
}

router.get('/bans', handle(async (req, res) => {
  const result = await pool.query('SELECT phone, reason, created_at FROM banned_phones ORDER BY created_at DESC')
  res.json(result.rows)
}))

router.post('/bans', handle(async (req, res) => {
  const phone = normalizePhone(req.body.phone)
  if (phone.length !== 9) return res.status(400).json({ error: 'Введите номер полностью, например 0555 123456' })
  const reason = String(req.body.reason || '').trim().slice(0, 200) || null
  const hidden = await banPhone(phone, reason)
  await logAction(req, 'Заблокировал номер', `0${phone}`, `Скрыто объявлений: ${hidden}${reason ? `. ${reason}` : ''}`)
  res.json({ ok: true, hidden })
}))

router.delete('/bans/:phone', handle(async (req, res) => {
  const phone = normalizePhone(req.params.phone)
  const result = await pool.query('DELETE FROM banned_phones WHERE phone = $1', [phone])
  if (!result.rowCount) return res.status(404).json({ error: 'Не найдено' })
  await logAction(req, 'Разблокировал номер', `0${phone}`)
  res.json({ ok: true })
}))

// ── Users ─────────────────────────────────────────────────
router.get('/users', handle(async (req, res) => {
  const q = String(req.query.q || '').trim()
  const digits = q.replace(/\D/g, '').replace(/^(996|0)/, '')
  const page = Math.max(1, parseInt(req.query.page) || 1)
  const params = []
  let where = 'true'
  if (q) {
    params.push(`%${q.toLowerCase()}%`)
    where = `(${sqlLower(`COALESCE(u.name, '')`)} LIKE $1 OR LOWER(COALESCE(u.email, '')) LIKE $1`
    if (digits.length >= 4) { params.push(`%${digits}%`); where += ' OR u.phone LIKE $2' }
    where += ')'
  }
  const total = await pool.query(`SELECT COUNT(*)::int AS n FROM users u WHERE ${where}`, params)
  const result = await pool.query(`
    SELECT u.id, u.name, u.email, u.phone, u.created_at, u.last_login_at, u.blocked_at,
           u.google_id IS NOT NULL AS google, u.apple_id IS NOT NULL AS apple, u.tg_id IS NOT NULL AS telegram,
           (SELECT COUNT(*)::int FROM listings l WHERE l.user_id = u.id) AS listings,
           (SELECT COUNT(*)::int FROM listings l WHERE l.user_id = u.id AND ${LIVE}) AS active
    FROM users u WHERE ${where}
    ORDER BY u.created_at DESC, u.id DESC
    LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`, params)
  res.json({ users: result.rows, total: total.rows[0].n, page, pages: Math.ceil(total.rows[0].n / PAGE_SIZE) })
}))

// Blocking an account also bans its confirmed number, otherwise the person would post from an old version of the app
router.post('/users/:id/:action', handle(async (req, res) => {
  const id = toId(req.params.id)
  const { action } = req.params
  if (!id || !['block', 'unblock'].includes(action)) return res.status(404).json({ error: 'Не найдено' })
  const user = (await pool.query(`UPDATE users SET blocked_at = ${action === 'block' ? 'NOW()' : 'NULL'}
    WHERE id = $1 RETURNING id, name, phone`, [id])).rows[0]
  if (!user) return res.status(404).json({ error: 'Не найдено' })
  const phone9 = normalizePhone(user.phone)
  let hidden = 0
  if (action === 'block') {
    const own = await pool.query(`UPDATE listings SET is_active = false, hidden_by = 'admin'
      WHERE user_id = $1 AND is_active = true`, [id])
    hidden = own.rowCount
    if (phone9.length === 9) hidden += await banPhone(phone9, `Пользователь #${id}`)
  } else if (phone9.length === 9) {
    await pool.query('DELETE FROM banned_phones WHERE phone = $1', [phone9])
  }
  await logAction(req, action === 'block' ? 'Заблокировал пользователя' : 'Разблокировал пользователя', `#${id}`,
    [user.name, action === 'block' && `Скрыто объявлений: ${hidden}`].filter(Boolean).join('. '))
  res.json({ ok: true, hidden })
}))

// ── App versions ──────────────────────────────────────────
const VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/
const versionNumber = (v) => v.split('.').reduce((n, part) => n * 10000 + Number(part), 0)

router.get('/settings', handle(async (req, res) => {
  const result = await pool.query(`SELECT key, value FROM app_config WHERE key IN ('latest_version', 'min_version')`)
  res.json(Object.fromEntries(result.rows.map(r => [r.key, r.value])))
}))

router.put('/settings', handle(async (req, res) => {
  const latest = String(req.body.latest_version || '').trim()
  const min = String(req.body.min_version || '').trim()
  if (!VERSION.test(latest) || !VERSION.test(min)) {
    return res.status(400).json({ error: 'Версия пишется так: 1.0.5' })
  }
  if (versionNumber(min) > versionNumber(latest)) {
    return res.status(400).json({ error: 'Минимальная версия не может быть новее последней' })
  }
  await pool.query(`INSERT INTO app_config (key, value) VALUES ('latest_version', $1), ('min_version', $2)
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [latest, min])
  await logAction(req, 'Изменил версии приложения', null, `Последняя ${latest}, минимальная ${min}`)
  res.json({ latest_version: latest, min_version: min })
}))

// ── AI ────────────────────────────────────────────────────
async function aiState() {
  const rows = (await pool.query(`SELECT model, COUNT(*) FILTER (WHERE day = ${ai.TODAY} AND NOT is_test)::int AS today,
      COUNT(*) FILTER (WHERE NOT is_test)::int AS month, SUM(input_tokens)::float AS input, SUM(output_tokens)::float AS output
    FROM ai_usage WHERE day >= date_trunc('month', ${ai.TODAY}) GROUP BY model`)).rows
  const sum = (f) => rows.reduce((n, r) => n + f(r), 0)
  return {
    ...await ai.getConfig(), has_key: ai.hasKey(), user_limit: ai.USER_DAILY_LIMIT,
    models: Object.entries(ai.MODELS).map(([id, m]) => ({ id, name: m.name })),
    today: sum(r => r.today), month: sum(r => r.month), month_cost: sum(r => ai.cost(r.model, r.input, r.output)),
  }
}

router.get('/ai', handle(async (req, res) => res.json(await aiState())))

router.put('/ai', handle(async (req, res) => {
  const { enabled, model } = req.body
  const limit = req.body.dailyLimit === '' ? NaN : Number(req.body.dailyLimit)
  if (typeof enabled !== 'boolean' || !Object.hasOwn(ai.MODELS, model)) return res.status(400).json({ error: 'Проверьте настройки' })
  if (!Number.isInteger(limit) || limit < 0 || limit > 10000) return res.status(400).json({ error: 'Лимит в день: число от 0 до 10000' })
  await pool.query(`INSERT INTO app_config (key, value) VALUES ('ai_enabled', $1), ('ai_model', $2), ('ai_daily_limit', $3)
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [enabled ? 'yes' : 'no', model, String(limit)])
  await logAction(req, 'Изменил настройки ИИ', null, `${enabled ? 'Включён' : 'Выключен'}, ${ai.MODELS[model].name}, до ${limit} в день`)
  res.json(await aiState())
}))

// What AI would write for a published listing. Nothing is changed in the listing
router.post('/ai/test', handle(async (req, res) => {
  const { model } = req.body
  if (!Object.hasOwn(ai.MODELS, model)) return res.status(400).json({ error: 'Проверьте настройки' })
  if (!ai.hasKey()) return res.status(400).json({ error: 'В Railway нет ключа ANTHROPIC_API_KEY' })
  const l = (await pool.query('SELECT id, title, category, photos FROM listings WHERE id = $1', [toId(req.body.id)])).rows[0]
  if (!l) return res.status(404).json({ error: 'Не найдено' })
  if (!(l.photos || []).some(ai.isOwnPhoto)) return res.status(400).json({ error: 'У объявления нет фото' })
  const started = Date.now()
  try {
    const { suggestion, usage } = await ai.suggestListing({ photos: l.photos, model })
    await pool.query(`INSERT INTO ai_usage (model, day, is_test, input_tokens, output_tokens) VALUES ($1, ${ai.TODAY}, true, $2, $3)`,
      [model, usage.input, usage.output])
    res.json({
      id: l.id, photo: l.photos[0], title: l.title, category: l.category, suggestion,
      cost: ai.cost(model, usage.input, usage.output), seconds: (Date.now() - started) / 1000,
    })
  } catch (e) {
    console.error('[ai test]', e.status || '', e.message)
    // The admin sees the reason: a wrong key, no money, no connection
    res.status(502).json({ error: `ИИ не ответил: ${String(e.message).slice(0, 200)}` })
  }
}))

// ── Log ───────────────────────────────────────────────────
router.get('/log', handle(async (req, res) => {
  const result = await pool.query('SELECT * FROM admin_log ORDER BY id DESC LIMIT 200')
  res.json(result.rows)
}))

module.exports = router
