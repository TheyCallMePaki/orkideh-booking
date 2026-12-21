import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto'
import { hmac } from '../auth/secret'

export const OTP_LENGTH = 6

/** Six digits from the CSPRNG. `Math.random` is not acceptable for a credential. */
export function generateCode(): string {
  return String(randomInt(0, 10 ** OTP_LENGTH)).padStart(OTP_LENGTH, '0')
}

export function newSalt(): string {
  return randomBytes(16).toString('hex')
}

/**
 * HMAC-SHA256 over salt and code, keyed with `AUTH_SECRET` (auth/secret.ts). Until phase 4b this
 * was a bare SHA-256, and a six-digit space is a million hashes: anyone who read the table during
 * a code's five minutes could recover a working code offline, an admin login code included.
 * Keyed, a table dump alone yields nothing. The attempt cap and the five-minute TTL are still
 * what stop guessing online. In production with no secret this throws; `issueChallenge` checks
 * `authSecretAvailable()` first, so that throw is a programmer error.
 */
export function hashCode(code: string, salt: string): string {
  return hmac('otp', `${salt}:${code}`)
}

/** Constant-time. A length mismatch is a plain `false`, never a throw. */
export function codeMatches(code: string, salt: string, hash: string): boolean {
  const a = Buffer.from(hashCode(code, salt), 'hex')
  const b = Buffer.from(hash, 'hex')
  return a.length === b.length && timingSafeEqual(a, b)
}
