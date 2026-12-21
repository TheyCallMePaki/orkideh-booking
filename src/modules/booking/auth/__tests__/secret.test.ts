import { afterEach, describe, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { AuthSecretMissingError, authSecretAvailable, hmac } from '../secret'

afterEach(() => { vi.unstubAllEnvs() })

describe('hmac', () => {
  it('is keyed: another secret gives another hash', () => {
    vi.stubEnv('AUTH_SECRET', 'a'.repeat(32))
    const first = hmac('otp', 'salt:123456')
    vi.stubEnv('AUTH_SECRET', 'b'.repeat(32))
    expect(hmac('otp', 'salt:123456')).not.toBe(first)
  })

  it('keeps the labels apart, so an OTP hash never stands in for a session hash', () => {
    expect(hmac('otp', 'x')).not.toBe(hmac('session', 'x'))
  })

  it('is not the old unkeyed SHA-256', () => {
    expect(hmac('otp', 'salt:123456')).not.toBe(createHash('sha256').update('salt:123456').digest('hex'))
    expect(hmac('otp', 'salt:123456')).toMatch(/^[0-9a-f]{64}$/)
  })

  it('falls back to the development constant outside production', () => {
    vi.stubEnv('AUTH_SECRET', '')
    expect(authSecretAvailable()).toBe(true)
    expect(hmac('session', 'x')).toMatch(/^[0-9a-f]{64}$/)
  })

  it('refuses in production with no secret or a short one', () => {
    vi.stubEnv('NODE_ENV', 'production')
    for (const value of ['', 'too-short']) {
      vi.stubEnv('AUTH_SECRET', value)
      expect(authSecretAvailable()).toBe(false)
      expect(() => hmac('otp', 'x')).toThrow(AuthSecretMissingError)
    }
  })

  it('works in production with a 32-character secret', () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('AUTH_SECRET', 'c'.repeat(32))
    expect(authSecretAvailable()).toBe(true)
  })
})
