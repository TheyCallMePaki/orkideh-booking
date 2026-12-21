import { describe, it, expect } from 'vitest'
import { formatAt, formatDay, formatInt, formatLastLogin, formatStaffPhone, formatTime, formatUntil } from '../format'

describe('formatInt', () => {
  it('formats a large number with comma grouping, Latin digits', () => {
    expect(formatInt(12_000_000)).toBe('12,000,000')
  })

  it('formats a small number without grouping', () => {
    expect(formatInt(20)).toBe('20')
  })

  it('never contains a Persian or Arabic-Indic digit', () => {
    expect(formatInt(12_000_000)).toMatch(/^[0-9,]+$/)
    expect(formatInt(20)).toMatch(/^[0-9,]+$/)
  })
})

// 2026-10-03 is شنبه 11 مهر 1405; Tehran is UTC+03:30 all year.
describe('the panel\'s dates', () => {
  const tz = 'Asia/Tehran'

  it('formatAt is the weekday, the day and the month, then the 24-hour time, Latin digits', () => {
    expect(formatAt(new Date('2026-10-03T08:20:00Z'), tz)).toBe('شنبه 11 مهر · 11:50')
  })

  it('takes the day in the clinic\'s zone, not UTC\'s', () => {
    expect(formatAt(new Date('2026-10-02T21:00:00Z'), tz)).toBe('شنبه 11 مهر · 00:30')
    expect(formatDay(new Date('2026-10-02T21:00:00Z'), tz)).toBe('شنبه 11 مهر')
  })

  it('formatTime pads the hour', () => {
    expect(formatTime(new Date('2026-10-03T04:32:00Z'), tz)).toBe('08:02')
  })

  it('formatLastLogin drops the weekday, and adds the year only when it is not this year\'s', () => {
    const now = new Date('2026-10-03T10:00:00Z')
    expect(formatLastLogin(new Date('2026-10-03T10:28:00Z'), tz, now)).toBe('11 مهر 13:58')
    expect(formatLastLogin(new Date('2025-10-03T10:28:00Z'), tz, now)).toBe('11 مهر 1404 13:58')
  })

  it('formatUntil: the time alone on the same day, «فردا» on the next, the whole date after that', () => {
    const from = new Date('2026-10-03T10:28:00Z') // 13:58
    expect(formatUntil(from, new Date('2026-10-03T18:00:00Z'), tz)).toBe('21:30')
    expect(formatUntil(from, new Date('2026-10-03T22:28:00Z'), tz)).toBe('فردا 01:58')
    expect(formatUntil(from, new Date('2026-10-05T05:00:00Z'), tz)).toBe('دوشنبه 13 مهر · 08:30')
  })
})

describe('formatStaffPhone', () => {
  it('groups an Iranian mobile and leaves anything else as stored', () => {
    expect(formatStaffPhone('+989120000001')).toBe('+98 912 000 0001')
    expect(formatStaffPhone('+4412345')).toBe('+4412345')
  })
})
