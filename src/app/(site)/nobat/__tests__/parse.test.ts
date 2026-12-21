import { describe, it, expect } from 'vitest'
import {
  parseSlug, parseDay, parseStartMinutes, parseDays, parsePhoneInput, parseCode, parseName, parseChallengeId,
} from '../parse'

describe('parse', () => {
  it('slug: lower-case Latin, digits, hyphens, at most 60', () => {
    expect(parseSlug('endolift-2')).toBe('endolift-2')
    expect(() => parseSlug('Endolift')).toThrow()
    expect(() => parseSlug('a'.repeat(61))).toThrow()
    expect(() => parseSlug('../etc')).toThrow()
    expect(() => parseSlug(undefined)).toThrow()
  })

  it('day: Jalali in either digit script, either separator', () => {
    expect(parseDay('1405/06/22')).toEqual({ jy: 1405, jm: 6, jd: 22 })
    expect(parseDay('۱۴۰۵-۶-۲۲')).toEqual({ jy: 1405, jm: 6, jd: 22 })
    expect(() => parseDay('1405/13/01')).toThrow('تاریخ')
    expect(() => parseDay(42)).toThrow()
  })

  it('start minutes: an integer inside the day', () => {
    expect(parseStartMinutes(600)).toBe(600)
    expect(() => parseStartMinutes(600.5)).toThrow()
    expect(() => parseStartMinutes(-1)).toThrow()
    expect(() => parseStartMinutes(1440)).toThrow()
    expect(() => parseStartMinutes('600')).toThrow()
  })

  it('days: 1 to 62', () => {
    expect(parseDays(31)).toBe(31)
    expect(() => parseDays(0)).toThrow()
    expect(() => parseDays(63)).toThrow()
  })

  it('phone: bounded, normalised', () => {
    expect(parsePhoneInput('۰۹۱۲ ۱۲۳ ۴۵۶۷')).toBe('+989121234567')
    expect(() => parsePhoneInput('0912')).toThrow('شماره موبایل')
    expect(() => parsePhoneInput('9'.repeat(31))).toThrow()
  })

  it('code: six digits in either script, spaces ignored', () => {
    expect(parseCode('۱۲۳ ۴۵۶')).toBe('123456')
    expect(parseCode('123456')).toBe('123456')
    expect(() => parseCode('12345')).toThrow('6 رقم')
    expect(() => parseCode('12345a')).toThrow()
  })

  it('name: optional, trimmed, bounded', () => {
    expect(parseName('  مریم ')).toBe('مریم')
    expect(parseName('')).toBeUndefined()
    expect(parseName(undefined)).toBeUndefined()
    expect(() => parseName('ا'.repeat(121))).toThrow()
  })

  it('challenge id: a uuid, refused with the expired-code message', () => {
    expect(parseChallengeId('00000000-0000-0000-0000-000000000000')).toBe('00000000-0000-0000-0000-000000000000')
    expect(() => parseChallengeId('not-a-uuid')).toThrow('کد منقضی')
  })
})
