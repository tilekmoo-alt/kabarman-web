require('dotenv').config()
const express = require('express')
const cors = require('cors')
const rateLimit = require('express-rate-limit')
const path = require('path')
const pool = require('./db/pool')
const { LEGACY_CATEGORIES } = require('./utils/categories')

const providersRouter = require('./routes/providers')
const miscRouter = require('./routes/misc')
const listingsRouter = require('./routes/listings')
const authRouter = require('./routes/auth')
const appLinkRouter = require('./routes/applink')
const adminRouter = require('./routes/admin')
const meRouter = require('./routes/me')
const aiRouter = require('./routes/ai')
const migrateAccounts = require('./db/accounts')

// One failed request must not stop the site for everyone
process.on('unhandledRejection', e => console.error('[unhandled]', e))

const app = express()
const PORT = process.env.PORT || 3001

async function runMigrations() {
  try {
    await pool.query(`ALTER TABLE providers ADD COLUMN IF NOT EXISTS photos JSONB DEFAULT '[]'`)
    await pool.query(`ALTER TABLE listings ADD COLUMN IF NOT EXISTS bumped_at TIMESTAMPTZ`)
    await pool.query(`ALTER TABLE listings ADD COLUMN IF NOT EXISTS contact_phone2 TEXT`)
    await pool.query(`ALTER TABLE listings ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'KGS'`)
    // App version control: the app shows an update banner (latest) or blocks old builds (min)
    await pool.query(`CREATE TABLE IF NOT EXISTS app_config (key TEXT PRIMARY KEY, value TEXT NOT NULL)`)
    await pool.query(`INSERT INTO app_config (key, value) VALUES ('latest_version', '1.0.1'), ('min_version', '1.0.0')
      ON CONFLICT (key) DO NOTHING`)
    // Clicks on the kabarman.kg/app download link
    await pool.query(`CREATE TABLE IF NOT EXISTS app_link_clicks (
      id SERIAL PRIMARY KEY, src TEXT, platform TEXT, created_at TIMESTAMPTZ DEFAULT NOW())`)
    // Move listings from old category names to current ones (old app versions still send them)
    for (const [from, to] of Object.entries(LEGACY_CATEGORIES)) {
      await pool.query('UPDATE listings SET category = $2 WHERE category = $1', [from, to])
    }
    // Модерация: забаненные авторы и журнал жалоб
    await pool.query(`CREATE TABLE IF NOT EXISTS banned_phones (
      phone TEXT PRIMARY KEY, reason TEXT, created_at TIMESTAMPTZ DEFAULT NOW())`)
    await pool.query(`CREATE TABLE IF NOT EXISTS reports (
      id SERIAL PRIMARY KEY, type TEXT NOT NULL, target_id INTEGER NOT NULL,
      reason TEXT, created_at TIMESTAMPTZ DEFAULT NOW())`)
    // Admin panel: handled reports, counters and the log of actions
    await pool.query(`ALTER TABLE reports ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ`)
    await pool.query(`ALTER TABLE reports ADD COLUMN IF NOT EXISTS resolved_by TEXT`)
    await pool.query(`CREATE TABLE IF NOT EXISTS listing_views (
      listing_id INTEGER NOT NULL, day DATE NOT NULL, count INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (listing_id, day))`)
    // Taps on "Call", "WhatsApp" and "Telegram" in a listing
    await pool.query(`CREATE TABLE IF NOT EXISTS listing_contacts (
      listing_id INTEGER NOT NULL, day DATE NOT NULL, kind TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (listing_id, day, kind))`)
    await pool.query(`CREATE TABLE IF NOT EXISTS search_log (
      id SERIAL PRIMARY KEY, q TEXT NOT NULL, found INTEGER NOT NULL, created_at TIMESTAMPTZ DEFAULT NOW())`)
    // One row per listing filled in by AI: for the daily limits and the cost
    await pool.query(`CREATE TABLE IF NOT EXISTS ai_usage (
      id SERIAL PRIMARY KEY, user_id INTEGER, model TEXT NOT NULL, day DATE NOT NULL, is_test BOOLEAN NOT NULL DEFAULT false,
      input_tokens INTEGER NOT NULL DEFAULT 0, output_tokens INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMPTZ DEFAULT NOW())`)
    await pool.query('CREATE INDEX IF NOT EXISTS ai_usage_day ON ai_usage (day)')
    await pool.query(`CREATE TABLE IF NOT EXISTS admin_log (
      id SERIAL PRIMARY KEY, username TEXT, action TEXT NOT NULL, target TEXT, details TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW())`)
    await pool.query(`
      INSERT INTO categories (name, emoji, is_active, sort_order)
      SELECT 'Попутка', '🚌', true, 99
      WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = 'Попутка')
    `)
  } catch (e) {
    console.error('Migration error:', e.message)
  }
}
runMigrations().then(() => migrateAccounts(pool))

app.set('trust proxy', 1)
app.use(cors({ origin: process.env.FRONTEND_URL || '*', credentials: true }))
app.use(express.json())
// Mobile operators in KG put thousands of users behind one IP (CGNAT),
// so reading is limited loosely and only writes are limited strictly.
app.use(rateLimit({ windowMs: 15 * 60 * 1000, max: 3000, standardHeaders: true, legacyHeaders: false }))
const writeLimit = rateLimit({
  windowMs: 60 * 60 * 1000, max: 300, standardHeaders: true, legacyHeaders: false,
  // Counting taps on "Call" must not use up the limit for posting listings
  skip: req => req.method === 'GET' || /^\/api\/listings\/\d+\/contact$/.test(req.originalUrl),
  message: { error: 'Слишком много запросов. Попробуйте через час.' },
})
app.use(['/api/listings', '/api/report', '/api/me', '/api/ai'], writeLimit)

app.use('/api/providers', providersRouter)
app.use('/api/listings', listingsRouter)
app.use('/api/auth', authRouter)
app.use('/api/me', meRouter)
app.use('/api/ai', aiRouter)
app.use('/api/admin', adminRouter)
app.use('/api', miscRouter)

app.use('/app', appLinkRouter)

app.get('/health', (req, res) => res.json({ status: 'ok', app: 'Кабарман API' }))

// В проде отдаём фронтенд
if (process.env.NODE_ENV === 'production') {
  app.use(express.static(path.join(__dirname, '../public')))
  app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, '../public/index.html'))
  })
}

app.listen(PORT, () => {
  console.log(`🚀 Кабарман API запущен на порту ${PORT}`)
})
