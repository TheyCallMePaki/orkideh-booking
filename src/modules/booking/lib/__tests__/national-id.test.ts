import { describe, it, expect } from 'vitest'
import { isValidNationalId, normalizeNationalId } from '../national-id'

describe('isValidNationalId', () => {
  it('accepts a real checksum', () => {
    expect(isValidNationalId('1234567891')).toBe(true)
    expect(isValidNationalId('0084575948')).toBe(true)
  })

  it('rejects a number whose check digit is wrong by one', () => {
    expect(isValidNationalId('1234567890')).toBe(false)
  })

  // This is the test that earns its keep. 1111111111 PASSES the checksum
  // arithmetic: the weighted sum is 54, 54 % 11 is 10, 11 - 10 is 1, and the
  // tenth digit is 1. Without an explicit repdigit guard it walks straight in.
  it('rejects repeated digits even though they satisfy the checksum', () => {
    expect(isValidNationalId('1111111111')).toBe(false)
    expect(isValidNationalId('0000000000')).toBe(false)
  })

  it('rejects anything that is not exactly ten digits', () => {
    expect(isValidNationalId('123456789')).toBe(false)
    expect(isValidNationalId('12345678911')).toBe(false)
    expect(isValidNationalId('')).toBe(false)
    expect(isValidNationalId('abcdefghij')).toBe(false)
  })

  it('accepts Persian digits, because that is what gets typed', () => {
    expect(isValidNationalId('۱۲۳۴۵۶۷۸۹۱')).toBe(true)
  })

  it('tolerates spaces and dashes from a copy-paste', () => {
    expect(isValidNationalId('123-456-7891')).toBe(true)
  })
})

describe('normalizeNationalId', () => {
  it('returns ten Latin digits with the separators stripped', () => {
    expect(normalizeNationalId('۱۲۳-۴۵۶-۷۸۹۱')).toBe('1234567891')
  })
})
