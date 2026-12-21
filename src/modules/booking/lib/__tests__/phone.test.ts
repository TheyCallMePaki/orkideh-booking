import { describe, it, expect } from 'vitest'
import { normalizePhone } from '../phone'

describe('normalizePhone', () => {
  it.each([
    ['09121234567', '+989121234567'],
    ['+989121234567', '+989121234567'],
    ['00989121234567', '+989121234567'],
    ['9121234567', '+989121234567'],
    ['۰۹۱۲۱۲۳۴۵۶۷', '+989121234567'],
    ['0912 123 4567', '+989121234567'],
  ])('normalizes %s', (input, expected) => {
    expect(normalizePhone(input)).toBe(expected)
  })

  it.each(['0212345678', '0912123456', 'salam', ''])('rejects %s', (input) => {
    expect(normalizePhone(input)).toBeNull()
  })
})
