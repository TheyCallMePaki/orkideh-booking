import { createHmac } from 'node:crypto'

/**
 * The one server secret behind every hash an attacker could otherwise brute-force offline: OTP
 * codes (six digits, a million tries) and admin session tokens (spec 4b §3.2). HMAC-SHA256 keyed
 * with `AUTH_SECRET`, with a label per use so an OTP hash can never stand in for a session hash.
 *
 * Production without a usable secret refuses: no code is sent and no session is created, so
 * the booking and the panel fail closed. "Usable" is at least 32 characters
 * (`openssl rand -hex 32` gives 64). Anywhere else a fixed development constant stands in, so
 * `.env.local` needs nothing new and the tests run without one.
 */
const DEV_SECRET = 'orkideh-development-auth-secret-never-in-production'
export const MIN_SECRET_LENGTH = 32

export class AuthSecretMissingError extends Error {
  override name = 'AuthSecretMissingError'
}

function secret(): string | null {
  const s = process.env.AUTH_SECRET
  if (s && s.length >= MIN_SECRET_LENGTH) return s
  return process.env.NODE_ENV === 'production' ? null : DEV_SECRET
}

/** False only in production with no usable `AUTH_SECRET`. Callers check it before writing anything. */
export function authSecretAvailable(): boolean {
  return secret() !== null
}

/** One label per use, so no hash can stand in for another kind: codes, sessions, known browsers. */
export type HmacLabel = 'otp' | 'session' | 'device'

export function hmac(label: HmacLabel, value: string): string {
  const s = secret()
  if (s === null) throw new AuthSecretMissingError('AUTH_SECRET is not set')
  return createHmac('sha256', s).update(`${label}:${value}`).digest('hex')
}
