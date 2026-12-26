// Checks sign-in tokens from Google and Apple: signature, issuer, expiry and that the token was issued for our app
const crypto = require('crypto')
const jwt = require('jsonwebtoken')

const list = (...values) => values.join(',').split(',').map(s => s.trim()).filter(Boolean)

const PROVIDERS = {
  google: {
    keysUrl: 'https://www.googleapis.com/oauth2/v3/certs',
    issuer: ['https://accounts.google.com', 'accounts.google.com'],
    // Client ids are public. These are the Web and iOS clients of the app
    audience: () => list(
      '745952793558-aq3e5jcljmgnjeog7kpjdus8dodf7m1o.apps.googleusercontent.com',
      '745952793558-vqn81d7di0g4jvno7e6tgoej6sumlsql.apps.googleusercontent.com',
      process.env.GOOGLE_CLIENT_ID || '', process.env.GOOGLE_CLIENT_IDS || ''),
  },
  apple: {
    keysUrl: 'https://appleid.apple.com/auth/keys',
    issuer: ['https://appleid.apple.com'],
    audience: () => ['kg.kabarman.app'],
  },
}

const cache = {}

async function publicKey(provider, kid) {
  const cached = cache[provider]
  const age = cached ? Date.now() - cached.time : Infinity
  // An unknown key means the provider has rotated them, but do not refetch more than once a minute
  if (age > 6 * 3600e3 || (!cached.keys[kid] && age > 60e3)) {
    const res = await fetch(PROVIDERS[provider].keysUrl, { signal: AbortSignal.timeout(10000) })
    if (!res.ok) throw new Error(`${provider} keys: ${res.status}`)
    const { keys } = await res.json()
    cache[provider] = { time: Date.now(), keys: Object.fromEntries(keys.map(k => [k.kid, k])) }
  }
  const jwk = cache[provider].keys[kid]
  return jwk ? crypto.createPublicKey({ key: jwk, format: 'jwk' }) : null
}

// Returns the token payload, or null when the token is not valid. Throws when the provider is unreachable
async function verifyIdToken(provider, token) {
  const { issuer, audience } = PROVIDERS[provider]
  const kid = typeof token === 'string' && jwt.decode(token, { complete: true })?.header?.kid
  if (!kid) return null
  const key = await publicKey(provider, kid)
  if (!key) return null
  try {
    return jwt.verify(token, key, { algorithms: ['RS256'], issuer, audience: audience() })
  } catch {
    return null
  }
}

module.exports = { verifyIdToken }
