// Smart download link: kabarman.kg/app
// iPhone/iPad -> App Store, Android -> Google Play, anything else -> a page with both buttons.
// Optional ?src=insta (or any label) is stored so we can count where installs come from.
const express = require('express')
const pool = require('../db/pool')

const router = express.Router()

const IOS_URL = 'https://apps.apple.com/app/id6825905365'
const ANDROID_URL = 'https://play.google.com/store/apps/details?id=kg.kabarman.app'

function platformOf(ua) {
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios'
  if (/Android/i.test(ua)) return 'android'
  return 'other'
}

function cleanSrc(src) {
  return String(src || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40) || null
}

const PAGE = `<!DOCTYPE html>
<html lang="ru"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Скачать ТезТап</title>
<meta name="description" content="ТезТап — бесплатные объявления Кыргызстана. Скачайте приложение для iPhone и Android.">
<style>
body{margin:0;font-family:-apple-system,Segoe UI,Roboto,sans-serif;background:#F97316;color:#fff;
min-height:100vh;display:flex;align-items:center;justify-content:center;text-align:center}
.box{padding:32px 20px;max-width:420px}
img.logo{width:110px;height:110px;border-radius:24px;background:#fff;padding:8px;box-sizing:border-box}
h1{font-size:28px;margin:18px 0 6px}p{margin:0 0 26px;opacity:.9;font-size:16px}
a.btn{display:block;background:#111;color:#fff;text-decoration:none;padding:15px;border-radius:12px;
font-size:17px;font-weight:600;margin:0 0 12px}
a.site{color:#fff;opacity:.85;font-size:15px}
</style></head><body><div class="box">
<img class="logo" src="/logo-icon.png" alt="ТезТап">
<h1>ТезТап</h1>
<p>Бесплатные объявления Кыргызстана</p>
<a class="btn" href="${IOS_URL}">Скачать в App Store</a>
<a class="btn" href="${ANDROID_URL}">Скачать в Google Play</a>
<br><a class="site" href="/">или открыть сайт kabarman.kg</a>
</div></body></html>`

router.get('/', (req, res) => {
  const platform = platformOf(req.get('user-agent') || '')
  const src = cleanSrc(req.query.src)

  // Counting must never delay or break the redirect
  pool.query('INSERT INTO app_link_clicks (src, platform) VALUES ($1, $2)', [src, platform])
    .catch(e => console.error('app_link_clicks:', e.message))

  res.set('Cache-Control', 'no-store')
  if (platform === 'ios') return res.redirect(302, IOS_URL)
  if (platform === 'android') {
    const url = src ? `${ANDROID_URL}&referrer=${encodeURIComponent('utm_source=' + src)}` : ANDROID_URL
    return res.redirect(302, url)
  }
  res.type('html').send(PAGE)
})

module.exports = router
