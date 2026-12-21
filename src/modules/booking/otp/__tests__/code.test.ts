import { describe, it, expect } from 'vitest'
import { createHash } from 'node:crypto'
import { generateCode, newSalt, hashCode, codeMatches } from '../code'

describe('otp codes', () => {
  it('generates six Latin digits, zero-padded', () => {
    for (let i = 0; i < 200; i++) expect(generateCode()).toMatch(/^[0-9]{6}$/)
  })

  it('hashes with the salt so the same code hashes differently per challenge', () => {
    const a = newSalt(); const b = newSalt()
    expect(a).not.toBe(b)
    expect(hashCode('123456', a)).not.toBe(hashCode('123456', b))
    expect(hashCode('123456', a)).toHaveLength(64)
  })

  it('matches the right code and refuses a wrong one or a wrong salt', () => {
    const salt = newSalt()
    const hash = hashCode('123456', salt)
    expect(codeMatches('123456', salt, hash)).toBe(true)
    expect(codeMatches('123457', salt, hash)).toBe(false)
    expect(codeMatches('123456', newSalt(), hash)).toBe(false)
    expect(codeMatches('123456', salt, 'zz')).toBe(false)
  })

  it('is keyed: the stored hash is not the old unkeyed sha256(salt:code)', () => {
    const salt = newSalt()
    expect(hashCode('123456', salt)).not.toBe(createHash('sha256').update(`${salt}:123456`).digest('hex'))
  })
})
