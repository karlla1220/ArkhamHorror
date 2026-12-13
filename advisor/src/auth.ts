/* Who is asking: the login token the backend issued, checked with the same
 * secret (JWT_SECRET) and nothing else. The backend (Auth/JWT.hs) signs HS256
 * with the secret's UTF-8 bytes as the key, claims { iss: "arkham", iat,
 * jwt: <user id> }, no expiry, and reads it from `Authorization: Token <jwt>`.
 * The swaps are advice only: the backend's own upgrade endpoint is the gate. */

import { createHmac, timingSafeEqual } from 'node:crypto'

const json = (part: string) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'))

/** The user id in a valid token, or null. */
export function userFromAuthorization(authorization: string | undefined, secret: string): string | null {
  const m = /^token\s+(\S+)$/i.exec(authorization?.trim() ?? '')
  if (!m) return null
  const parts = m[1].split('.')
  if (parts.length !== 3) return null
  const [header, payload, signature] = parts
  try {
    if (json(header).alg !== 'HS256') return null
    const expected = createHmac('sha256', Buffer.from(secret, 'utf8')).update(`${header}.${payload}`).digest()
    const given = Buffer.from(signature, 'base64url')
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null
    const claims = json(payload)
    // The backend issues none, but its verifier would refuse these, so do the same.
    const now = Date.now() / 1000
    if (typeof claims.exp === 'number' && now >= claims.exp) return null
    if (typeof claims.nbf === 'number' && now < claims.nbf) return null
    const user = claims.jwt
    return typeof user === 'number' || typeof user === 'string' ? String(user) : null
  } catch {
    return null
  }
}
