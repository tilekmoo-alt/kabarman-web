// Filling in a listing from its photos
const router = require('express').Router()
const { authUser } = require('../middleware/authUser')
const ai = require('../utils/ai')

const OFF = { error: 'ИИ сейчас недоступен. Заполните объявление сами.' }

// The app shows the button only when this says so
router.get('/', async (req, res) => {
  try {
    res.json({ enabled: ai.hasKey() && (await ai.getConfig()).enabled })
  } catch {
    res.json({ enabled: false })
  }
})

router.post('/listing', authUser, async (req, res) => {
  let id
  try {
    const { photos, title, description } = req.body
    if (!Array.isArray(photos) || !photos.some(ai.isOwnPhoto)) return res.status(400).json({ error: 'Сначала добавьте фото' })
    const config = await ai.getConfig()
    if (!ai.hasKey() || !config.enabled) return res.status(503).json(OFF)

    const place = await ai.reserve(req.user.id, config.model, config.dailyLimit)
    if (place.refused === 'user') {
      return res.status(429).json({ error: 'На сегодня помощь ИИ закончилась. Заполните объявление сами или попробуйте завтра.' })
    }
    if (place.refused) return res.status(503).json(OFF)
    id = place.id

    const { suggestion, usage } = await ai.suggestListing({ photos, title, description, model: config.model })
    await ai.finish(id, usage)
    if (!suggestion) return res.status(422).json({ error: 'ИИ не понял, что на фото. Заполните объявление сами или добавьте другое фото.' })
    res.json(suggestion)
  } catch (err) {
    console.error('[ai]', err.status || '', err.message)
    if (id) ai.release(id).catch(() => {}) // a failed try does not count
    res.status(503).json(OFF)
  }
})

module.exports = router
