// Anonymous counters for the admin panel: which listings are opened and what people search for.
// No user data is stored. A failed counter never breaks the page.
const pool = require('../db/pool')

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram/i

function countView(req, listingId) {
  if (BOT.test(req.get('user-agent') || '')) return
  pool.query(`
    INSERT INTO listing_views (listing_id, day, count)
    VALUES ($1, (NOW() AT TIME ZONE 'Asia/Bishkek')::date, 1)
    ON CONFLICT (listing_id, day) DO UPDATE SET count = listing_views.count + 1`, [listingId])
    .catch(e => console.error('[views]', e.message))
}

// Someone tapped "Call", "WhatsApp" or "Telegram"
const CONTACT_KINDS = ['call', 'whatsapp', 'telegram']
function countContact(listingId, kind) {
  if (!CONTACT_KINDS.includes(kind)) return
  pool.query(`
    INSERT INTO listing_contacts (listing_id, day, kind, count)
    SELECT id, (NOW() AT TIME ZONE 'Asia/Bishkek')::date, $2, 1 FROM listings WHERE id = $1 AND is_active = true
    ON CONFLICT (listing_id, day, kind) DO UPDATE SET count = listing_contacts.count + 1`, [listingId, kind])
    .catch(e => console.error('[contacts]', e.message))
}

function logSearch(req, q, found) {
  if (BOT.test(req.get('user-agent') || '')) return
  const text = String(q).toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 100)
  if (text.length < 2) return
  pool.query('INSERT INTO search_log (q, found) VALUES ($1, $2)', [text, found])
    .catch(e => console.error('[search]', e.message))
}

module.exports = { countView, countContact, logSearch }
