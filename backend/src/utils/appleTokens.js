// Apple requires that deleting an account also cancels its Sign in with Apple.
// Needs a key from developer.apple.com in APPLE_KEY_ID and APPLE_PRIVATE_KEY; without it both functions do nothing
const jwt = require('jsonwebtoken')

const APP = 'kg.kabarman.app'

async function call(path, params) {
  const { APPLE_KEY_ID, APPLE_PRIVATE_KEY, APPLE_TEAM_ID = 'DVR5F9DX62' } = process.env
  if (!APPLE_KEY_ID || !APPLE_PRIVATE_KEY) return null
  const secret = jwt.sign({}, APPLE_PRIVATE_KEY.replace(/\\n/g, '\n'), {
    algorithm: 'ES256', keyid: APPLE_KEY_ID.trim(), issuer: APPLE_TEAM_ID, audience: 'https://appleid.apple.com', subject: APP, expiresIn: '5m',
  })
  const res = await fetch(`https://appleid.apple.com/auth/${path}`, {
    method: 'POST',
    body: new URLSearchParams({ client_id: APP, client_secret: secret, ...params }),
    signal: AbortSignal.timeout(10000),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`Apple ${path}: ${res.status} ${text.slice(0, 200)}`)
  return text ? JSON.parse(text) : {}
}

const exchangeCode = async (code) =>
  (await call('token', { grant_type: 'authorization_code', code }))?.refresh_token || null

const revokeToken = (token) => call('revoke', { token, token_type_hint: 'refresh_token' })

module.exports = { exchangeCode, revokeToken }
